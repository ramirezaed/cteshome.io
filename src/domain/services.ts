import type { ListingBlock, Source } from './entities';
import type { PropertyDetails } from './property';

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  /** Con `hash` null compara contra un señuelo, para no delatar qué emails existen. */
  verify(password: string, hash: string | null): Promise<boolean>;
}

export interface RefreshClaims {
  userId: string;
  tokenId: string;
}

export interface TokenService {
  signAccess(userId: string): string;
  verifyAccess(token: string): string;
  signRefresh(userId: string): RefreshClaims & { token: string; expiresAt: Date };
  verifyRefresh(token: string): RefreshClaims;
}

export interface UrlGuard {
  /** Valida y normaliza una URL pública; lanza DomainError si apunta a una red interna. */
  assertPublic(url: string): Promise<string>;
}

export interface ListingScraper {
  scrape(source: Source): Promise<ListingBlock[]>;
}

export interface PropertyExtractor {
  readonly batchSize: number;
  /** Un resultado por bloque: null si no es un aviso, undefined si la respuesta no sirvió. */
  extract(blocks: ListingBlock[]): Promise<(PropertyDetails | null | undefined)[]>;
}

export interface ScrapeScheduler {
  enqueue(sourceId: string): void;
}

export interface Logger {
  info(context: object, message: string): void;
  warn(context: object, message: string): void;
  error(context: object, message: string): void;
}
