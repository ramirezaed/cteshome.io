import type { Source, User } from './entities';
import type { NewProperty, Page, Property, SearchCriteria } from './property';

export interface UserRepository {
  findByEmail(email: string): Promise<User | null>;
  findById(id: string): Promise<User | null>;
  create(user: Omit<User, 'id'>): Promise<User>;
}

export interface RefreshTokenRepository {
  save(id: string, userId: string, expiresAt: Date): Promise<void>;
  /** Revoca el token si seguía vigente. Atómico: solo un llamador obtiene `true`. */
  consume(id: string): Promise<boolean>;
  revoke(id: string): Promise<void>;
  revokeAllForUser(userId: string): Promise<void>;
  exists(id: string): Promise<boolean>;
}

export interface SourceRepository {
  findById(id: string): Promise<Source | null>;
  findAll(): Promise<Source[]>;
  markScraped(id: string, at: Date): Promise<void>;
}

export interface PropertyRepository {
  search(criteria: SearchCriteria, userId?: string): Promise<Page<Property & { contactada: boolean }>>;
  exists(propertyId: string): Promise<boolean>;
  /** Hash del último contenido procesado por URL, incluidos los bloques descartados. */
  findHashes(urls: string[]): Promise<Map<string, string>>;
  upsert(property: NewProperty): Promise<void>;
  /** Recuerda un bloque que no es un aviso, para no volver a enviarlo a la IA. */
  ignore(url: string, contentHash: string): Promise<void>;
  /** Marca como vistos los avisos sin cambios. */
  touch(urls: string[]): Promise<void>;
}

export interface ContactedEntry {
  contactedAt: Date;
  property: Property;
}

export interface ContactedRepository {
  mark(userId: string, propertyId: string): Promise<void>;
  list(userId: string, page: number, limit: number): Promise<Page<ContactedEntry>>;
  remove(userId: string, propertyId: string): Promise<boolean>;
  clear(userId: string): Promise<number>;
}
