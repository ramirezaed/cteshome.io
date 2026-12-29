import { Prisma } from '../../generated/prisma/client';
import type { Property as Row } from '../../generated/prisma/client';
import { DomainError } from '../../domain/errors';
import type { User } from '../../domain/entities';
import type { NewProperty, Property, SearchCriteria } from '../../domain/property';
import type {
  ContactedRepository, PropertyRepository, RefreshTokenRepository, SourceRepository, UserRepository,
} from '../../domain/repositories';
import type { Database } from './prisma';

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly db: Database) {}

  findByEmail(email: string) {
    return this.db.user.findUnique({ where: { email } });
  }

  findById(id: string) {
    return this.db.user.findUnique({ where: { id } });
  }

  async create(user: Omit<User, 'id'>) {
    try {
      return await this.db.user.create({ data: user });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new DomainError('CONFLICT', 'El email ya está registrado');
      }
      throw error;
    }
  }
}

export class PrismaRefreshTokenRepository implements RefreshTokenRepository {
  constructor(private readonly db: Database) {}

  async save(id: string, userId: string, expiresAt: Date) {
    await this.db.refreshToken.deleteMany({ where: { userId, expiresAt: { lt: new Date() } } });
    await this.db.refreshToken.create({ data: { id, userId, expiresAt } });
  }

  async consume(id: string) {
    const { count } = await this.db.refreshToken.updateMany({
      where: { id, revokedAt: null, expiresAt: { gt: new Date() } },
      data: { revokedAt: new Date() },
    });
    return count === 1;
  }

  async revoke(id: string) {
    await this.consume(id);
  }

  async revokeAllForUser(userId: string) {
    await this.db.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async exists(id: string) {
    return (await this.db.refreshToken.count({ where: { id } })) > 0;
  }
}

export class PrismaSourceRepository implements SourceRepository {
  constructor(private readonly db: Database) {}

  findById(id: string) {
    return this.db.source.findUnique({ where: { id } });
  }

  findAll() {
    return this.db.source.findMany({ orderBy: { createdAt: 'asc' } });
  }

  async markScraped(id: string, at: Date) {
    await this.db.source.update({ where: { id }, data: { lastScrapedAt: at } });
  }
}

const toProperty = (row: Row): Property => ({
  id: row.id,
  titulo: row.titulo,
  descripcion_corta: row.descripcionCorta,
  operacion: row.operacion,
  tipo_propiedad: row.tipoPropiedad,
  precio: row.precio?.toNumber() ?? null,
  moneda: row.moneda,
  expensas: row.expensas?.toNumber() ?? null,
  provincia: row.provincia,
  ciudad: row.ciudad,
  barrio: row.barrio,
  habitaciones: row.habitaciones,
  acepta_mascotas: row.aceptaMascotas,
  acepta_ninos: row.aceptaNinos,
  acepta_estudiantes: row.aceptaEstudiantes,
  url_original: row.urlOriginal,
  imagen_url: row.imagenUrl,
  fuente: row.fuente,
  createdAt: row.createdAt,
});

const toRow = (p: NewProperty) => ({
  titulo: p.titulo,
  descripcionCorta: p.descripcion_corta,
  operacion: p.operacion,
  tipoPropiedad: p.tipo_propiedad,
  precio: p.precio,
  moneda: p.moneda,
  expensas: p.expensas,
  provincia: p.provincia,
  ciudad: p.ciudad,
  barrio: p.barrio,
  habitaciones: p.habitaciones,
  aceptaMascotas: p.acepta_mascotas,
  aceptaNinos: p.acepta_ninos,
  aceptaEstudiantes: p.acepta_estudiantes,
  urlOriginal: p.url_original,
  imagenUrl: p.imagen_url,
  fuente: p.fuente,
  contentHash: p.contentHash,
});

function buildWhere(c: SearchCriteria, userId?: string): Prisma.PropertyWhereInput {
  const tristate = (wanted: boolean | undefined) => {
    if (wanted === undefined) return undefined;
    const value = wanted ? 'si' : 'no';
    return c.incluir_no_especificado ? { in: [value, 'no_especificado'] as const } : value;
  };
  const where: Prisma.PropertyWhereInput = {
    operacion: c.operacion,
    provincia: c.provincia ? { equals: c.provincia, mode: 'insensitive' } : undefined,
    tipoPropiedad: c.tipo_propiedad,
    habitaciones: c.habitaciones,
    moneda: c.moneda,
    precio: c.precio_max === undefined ? undefined : { lte: c.precio_max },
    aceptaMascotas: tristate(c.acepta_mascotas) as Prisma.PropertyWhereInput['aceptaMascotas'],
    aceptaNinos: tristate(c.acepta_ninos) as Prisma.PropertyWhereInput['aceptaNinos'],
    aceptaEstudiantes: tristate(c.acepta_estudiantes) as Prisma.PropertyWhereInput['aceptaEstudiantes'],
  };
  if (userId && !c.incluir_contactadas) where.contactedBy = { none: { userId } };
  return where;
}

export class PrismaPropertyRepository implements PropertyRepository {
  constructor(private readonly db: Database) {}

  async search(criteria: SearchCriteria, userId?: string) {
    const where = buildWhere(criteria, userId);
    const { page, limit } = criteria;
    const [rows, total] = await this.db.$transaction([
      this.db.property.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: { contactedBy: { where: { userId: userId ?? '00000000-0000-0000-0000-000000000000' } } },
      }),
      this.db.property.count({ where }),
    ]);
    const items = rows.map((r) => ({ ...toProperty(r), contactada: r.contactedBy.length > 0 }));
    return { items, page, limit, total };
  }

  async exists(id: string) {
    return (await this.db.property.count({ where: { id } })) > 0;
  }

  async findHashes(urls: string[]) {
    const [ignored, rows] = await Promise.all([
      this.db.ignoredBlock.findMany({ where: { url: { in: urls } } }),
      this.db.property.findMany({
        where: { urlOriginal: { in: urls } },
        select: { urlOriginal: true, contentHash: true },
      }),
    ]);
    return new Map([
      ...ignored.map((i) => [i.url, i.contentHash] as const),
      ...rows.map((r) => [r.urlOriginal, r.contentHash] as const),
    ]);
  }

  async upsert(property: NewProperty) {
    const data = toRow(property);
    await this.db.property.upsert({
      where: { urlOriginal: data.urlOriginal },
      create: data,
      update: { ...data, lastSeenAt: new Date() },
    });
  }

  async ignore(url: string, contentHash: string) {
    await this.db.ignoredBlock.upsert({ where: { url }, create: { url, contentHash }, update: { contentHash } });
  }

  async touch(urls: string[]) {
    await this.db.property.updateMany({ where: { urlOriginal: { in: urls } }, data: { lastSeenAt: new Date() } });
  }
}

export class PrismaContactedRepository implements ContactedRepository {
  constructor(private readonly db: Database) {}

  async mark(userId: string, propertyId: string) {
    await this.db.contacted.createMany({ data: [{ userId, propertyId }], skipDuplicates: true });
  }

  async list(userId: string, page: number, limit: number) {
    const [rows, total] = await this.db.$transaction([
      this.db.contacted.findMany({
        where: { userId },
        orderBy: [{ contactedAt: 'desc' }, { propertyId: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: { property: true },
      }),
      this.db.contacted.count({ where: { userId } }),
    ]);
    const items = rows.map((r) => ({ contactedAt: r.contactedAt, property: toProperty(r.property) }));
    return { items, page, limit, total };
  }

  async remove(userId: string, propertyId: string) {
    const { count } = await this.db.contacted.deleteMany({ where: { userId, propertyId } });
    return count > 0;
  }

  async clear(userId: string) {
    return (await this.db.contacted.deleteMany({ where: { userId } })).count;
  }
}
