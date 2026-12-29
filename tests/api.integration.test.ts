import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { IngestSource } from '../src/application/ingestion';
import { buildContainer } from '../src/container';
import type { ListingBlock } from '../src/domain/entities';
import type { PropertyDetails } from '../src/domain/property';
import { loadEnv } from '../src/infrastructure/config/env';
import { createPrismaClient, type Database } from '../src/infrastructure/persistence/prisma';
import { PrismaPropertyRepository, PrismaSourceRepository } from '../src/infrastructure/persistence/repositories';

/** Requiere una base ya migrada: TEST_DATABASE_URL. SE BORRAN SUS DATOS. */
const url = process.env.TEST_DATABASE_URL;
const silent = { info: () => {}, warn: () => {}, error: () => {} };
const ORIGIN = 'http://front.example.com';

const details = (over: Partial<PropertyDetails>): PropertyDetails => ({
  titulo: 'Depto', descripcion_corta: 'd', operacion: 'alquiler', tipo_propiedad: 'departamento', precio: 500000,
  moneda: 'ARS', expensas: null, provincia: 'Corrientes', ciudad: 'Corrientes', barrio: null, habitaciones: 1,
  acepta_mascotas: 'si', acepta_ninos: 'no_especificado', acepta_estudiantes: 'no_especificado', ...over,
});

describe.skipIf(!url)('API contra PostgreSQL', () => {
  let db: Database;
  let app: ReturnType<typeof buildContainer>['app'];
  let extractorCalls = 0;

  const ingest = async (sourceUrl: string, listings: [string, PropertyDetails][]) => {
    const sources = new PrismaSourceRepository(db);
    const source = await db.source.upsert({ where: { url: sourceUrl }, create: { url: sourceUrl, name: 'x' }, update: {} });
    const blocks: ListingBlock[] = listings.map(([u]) => ({ url: u, imageUrl: null, text: u, operationHint: null }));
    const useCase = new IngestSource(sources, new PrismaPropertyRepository(db), { scrape: async () => blocks },
      { batchSize: 10, extract: async (batch) => {
        extractorCalls += 1;
        return batch.map((b) => listings.find(([u]) => u === b.url)![1]);
      } }, silent);
    return useCase.execute(source.id);
  };

  beforeAll(async () => {
    db = createPrismaClient(url!);
    await db.$executeRawUnsafe('TRUNCATE "User","Source","Property","IgnoredBlock" CASCADE');
    const env = loadEnv({ DATABASE_URL: url, JWT_SECRET: 'a'.repeat(32), JWT_REFRESH_SECRET: 'b'.repeat(32), ALLOWED_ORIGIN: ORIGIN });
    app = buildContainer(env, db, silent).app;
    await ingest('https://publica.example.com/', [
      ['https://publica.example.com/1', details({})],
      ['https://publica.example.com/2', details({ habitaciones: 3, acepta_mascotas: 'no_especificado', precio: 900000 })],
    ]);
  });

  afterAll(async () => {
    await db?.$disconnect();
  });

  const register = async (email: string) => {
    const res = await request(app).post('/api/auth/register')
      .send({ nombre: 'Ana', apellido: 'Paz', email, password: 'contraseña-larga' }).expect(201);
    return { token: res.body.accessToken as string, cookie: res.headers['set-cookie']![0]! };
  };

  it('filtra en la búsqueda anónima', async () => {
    const search = async (query: string) => (await request(app).get(`/api/properties?${query}`).expect(200)).body;
    expect((await search('provincia=corrientes')).total).toBe(2);
    expect((await search('habitaciones=3%2B')).total).toBe(1);
    expect((await search('precio_max=600000&moneda=ARS')).total).toBe(1);
    expect((await search('acepta_mascotas=true')).total).toBe(1);
    expect((await search('acepta_mascotas=true&incluir_no_especificado=true')).total).toBe(2);
    expect((await search('limit=1&page=2')).items).toHaveLength(1);
  });

  it('no vuelve a llamar a la IA para avisos sin cambios', async () => {
    const before = extractorCalls;
    const summary = await ingest('https://publica.example.com/', [['https://publica.example.com/1', details({})]]);
    expect(summary).toMatchObject({ unchanged: 1, saved: 0 });
    expect(extractorCalls).toBe(before);
  });

  it('rota el refresh token y revoca todo si se reutiliza', async () => {
    const { cookie } = await register('rota@example.com');
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).toMatch(/SameSite=Strict/);
    const first = await request(app).post('/api/auth/refresh').set('Cookie', cookie).expect(200);
    await request(app).post('/api/auth/refresh').set('Cookie', cookie).expect(401);
    await request(app).post('/api/auth/refresh').set('Cookie', first.headers['set-cookie']![0]!).expect(401);
  });

  it('login, logout y CORS', async () => {
    await register('login@example.com');
    await request(app).post('/api/auth/login').send({ email: 'login@example.com', password: 'mala' }).expect(401);
    const ok = await request(app).post('/api/auth/login')
      .send({ email: 'LOGIN@example.com', password: 'contraseña-larga' }).expect(200);
    const cookie = ok.headers['set-cookie']![0]!;
    await request(app).post('/api/auth/logout').set('Cookie', cookie).expect(204);
    await request(app).post('/api/auth/refresh').set('Cookie', cookie).expect(401);
    const allowed = await request(app).get('/api/properties').set('Origin', ORIGIN).expect(200);
    expect(allowed.headers['access-control-allow-origin']).toBe(ORIGIN);
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');
    await request(app).get('/api/properties').set('Origin', 'http://malo.example.com').expect(403);
  });

  it('historial de contactadas por usuario', async () => {
    const ana = { Authorization: `Bearer ${(await register('ana@example.com')).token}` };
    const beto = { Authorization: `Bearer ${(await register('beto@example.com')).token}` };
    const total = async (auth: Record<string, string>, query = '') =>
      (await request(app).get(`/api/properties?${query}`).set(auth).expect(200)).body.total;
    const { id } = await db.property.findUniqueOrThrow({ where: { urlOriginal: 'https://publica.example.com/1' } });

    await request(app).post(`/api/contacted/${id}`).set(ana).expect(204);
    expect(await total(ana)).toBe(1);
    expect(await total(beto)).toBe(2);
    expect(await total(ana, 'incluir_contactadas=true')).toBe(2);
    expect((await request(app).get('/api/contacted').set(ana).expect(200)).body.total).toBe(1);
    await request(app).delete(`/api/contacted/${id}`).set(ana).expect(204);
    await request(app).post(`/api/contacted/${id}`).set(ana).expect(204);
    expect((await request(app).delete('/api/contacted').set(ana).expect(200)).body.deleted).toBe(1);
  });

  it('exige token y no expone rutas de fuentes', async () => {
    await request(app).get('/api/contacted').expect(401);
    await request(app).get('/api/properties').set('Authorization', 'Bearer basura').expect(401);
    await request(app).post('/api/sources').send({ url: 'https://example.com/' }).expect(404);
  });

  it('publica la documentación OpenAPI', async () => {
    await request(app).get('/docs/').expect(200);
    const init = await request(app).get('/docs/swagger-ui-init.js').expect(200);
    expect(init.text).toContain('/api/contacted/{id}');
  });
});
