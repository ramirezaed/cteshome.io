import type { Operation } from './property';

export interface User {
  id: string;
  nombre: string;
  apellido: string;
  email: string;
  passwordHash: string;
}

export type PublicUser = Omit<User, 'passwordHash'>;

export interface Source {
  id: string;
  url: string;
  name: string;
  rentUrl: string | null;
  saleUrl: string | null;
  lastScrapedAt: Date | null;
}

/** Bloque de texto de un aviso tal como se vio en la página. */
export interface ListingBlock {
  url: string;
  imageUrl: string | null;
  text: string;
  operationHint: Operation | null;
}
