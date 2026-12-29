import { describe, expect, it } from 'vitest';
import { normalizeProvince } from '../src/domain/province';
import { parseResponse } from '../src/infrastructure/ai/gemini-extractor';
import { QuotaExceededError, RequestQuota } from '../src/infrastructure/ai/quota';
import { withDeadline } from '../src/infrastructure/scraping/deadline';
import { sanitizeCards } from '../src/infrastructure/scraping/sanitize-cards';
import { isPublicAddress, PublicUrlGuard } from '../src/infrastructure/security/url-guard';
import { searchSchema } from '../src/presentation/http/schemas';

describe('protección SSRF', () => {
  const guard = new PublicUrlGuard(async (host) => (host === 'interno.example.com' ? ['10.0.0.5'] : ['93.184.216.34']));

  it.each([
    '127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '0.0.0.0',
    '100.64.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1',
  ])('rechaza la IP %s', (ip) => expect(isPublicAddress(ip)).toBe(false));

  it.each([
    'http://localhost/', 'http://2130706433/', 'http://0x7f.0.0.1/', 'http://[::1]/', 'http://db:5432/',
    'ftp://example.com/', 'http://user:pass@example.com/', 'https://example.com:8080/',
    'http://interno.example.com/', 'http://algo.internal/', 'no-es-una-url',
  ])('rechaza %s', async (url) => await expect(guard.assertPublic(url)).rejects.toThrow());

  it('normaliza una URL pública', async () => {
    await expect(guard.assertPublic('https://Example.com/avisos#x')).resolves.toBe('https://example.com/avisos');
  });
});

describe('dominio y entrada', () => {
  it('normaliza provincias', () => {
    expect(normalizeProvince('  cordoba ')).toBe('Córdoba');
    expect(normalizeProvince('CABA')).toBe('Ciudad Autónoma de Buenos Aires');
  });

  it('interpreta los filtros del query string', () => {
    const query = searchSchema.parse({ operacion: 'todos', habitaciones: '3+', acepta_mascotas: 'false' });
    expect(query).toMatchObject({ operacion: undefined, habitaciones: 3, acepta_mascotas: false, page: 1 });
    expect(searchSchema.parse({ habitaciones: 'monoambiente' }).habitaciones).toBe(0);
  });

  it('exige moneda junto a precio_max', () => {
    expect(searchSchema.safeParse({ precio_max: '100' }).success).toBe(false);
  });
});

describe('respuesta de Gemini', () => {
  const item = {
    id: 1, es_propiedad: true, titulo: 't', descripcion_corta: 'd', operacion: 'venta', tipo_propiedad: 'casa',
    precio: 10, moneda: 'USD', expensas: null, provincia: 'corrientes', ciudad: 'Corrientes', barrio: null,
    habitaciones: 5, acepta_mascotas: 'si', acepta_ninos: 'no_especificado', acepta_estudiantes: 'no',
  };

  it('descarta elementos inválidos sin perder el lote', () => {
    const result = parseResponse(JSON.stringify([{ id: 0, titulo: 'x' }, item, { ...item, id: 9 }]), 2);
    expect(result[0]).toBeUndefined();
    expect(result[1]).toMatchObject({ provincia: 'Corrientes', habitaciones: 3, precio: 10 });
    expect(result).toHaveLength(2);
  });
});

describe('cuota', () => {
  it('espacia las llamadas y respeta el tope diario', async () => {
    const waits: number[] = [];
    const quota = new RequestQuota(10, 2, () => 0, async (ms) => void waits.push(ms));
    await quota.acquire();
    await quota.acquire();
    expect(waits).toEqual([0, 6000]);
    await expect(quota.acquire()).rejects.toBeInstanceOf(QuotaExceededError);
  });
});

describe('resultado de la página no confiable', () => {
  const card = (url: string, imageUrl: string | null = null) => ({ url, imageUrl, text: 'x'.repeat(5000) });

  it('descarta URLs de otro sitio o esquema y acota tamaño y cantidad', () => {
    const cards = sanitizeCards(
      [card('https://www.remax.com.ar/robado'), card('javascript:alert(1)'), card('https://evil.example.com/1', 'javascript:x'),
        card('https://evil.example.com/2'), card('https://evil.example.com/3')],
      'https://evil.example.com/', 2,
    );
    expect(cards.map((c) => c.url)).toEqual(['https://evil.example.com/1', 'https://evil.example.com/2']);
    expect(cards[0]).toMatchObject({ imageUrl: null });
    expect(cards[0]?.text).toHaveLength(1500);
  });

  it('corta un trabajo que no termina', async () => {
    await expect(withDeadline(new Promise(() => {}), 10)).rejects.toThrow('tiempo máximo');
  });
});
