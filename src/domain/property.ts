export const OPERATIONS = ['alquiler', 'venta'] as const;
export const PROPERTY_TYPES = ['casa', 'departamento', 'duplex', 'otro'] as const;
export const CURRENCIES = ['ARS', 'USD', 'NO_ESPECIFICADO'] as const;
export const TRISTATES = ['si', 'no', 'no_especificado'] as const;
/** 3 representa "3 o más". */
export const MAX_ROOMS_BUCKET = 3;

export type Operation = (typeof OPERATIONS)[number];
export type PropertyType = (typeof PROPERTY_TYPES)[number];
export type Currency = (typeof CURRENCIES)[number];
export type Tristate = (typeof TRISTATES)[number];

/** Datos que la IA extrae de un aviso. */
export interface PropertyDetails {
  titulo: string;
  descripcion_corta: string;
  operacion: Operation;
  tipo_propiedad: PropertyType;
  precio: number | null;
  moneda: Currency;
  expensas: number | null;
  provincia: string;
  ciudad: string;
  barrio: string | null;
  /** null cuando el aviso no lo informa. */
  habitaciones: number | null;
  acepta_mascotas: Tristate;
  acepta_ninos: Tristate;
  acepta_estudiantes: Tristate;
}

/** `url_original`, `imagen_url` y `fuente` salen del DOM, nunca de la IA. */
export interface NewProperty extends PropertyDetails {
  url_original: string;
  imagen_url: string | null;
  fuente: string;
  contentHash: string;
}

export interface Property extends PropertyDetails {
  id: string;
  url_original: string;
  imagen_url: string | null;
  fuente: string;
  createdAt: Date;
}

export interface SearchCriteria {
  operacion?: Operation;
  provincia?: string;
  tipo_propiedad?: PropertyType;
  habitaciones?: number;
  precio_max?: number;
  moneda?: Currency;
  acepta_mascotas?: boolean;
  acepta_ninos?: boolean;
  acepta_estudiantes?: boolean;
  incluir_no_especificado: boolean;
  incluir_contactadas: boolean;
  page: number;
  limit: number;
}

export interface Page<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
}
