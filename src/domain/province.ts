const PROVINCES = [
  'Buenos Aires', 'Ciudad Autónoma de Buenos Aires', 'Catamarca', 'Chaco', 'Chubut', 'Córdoba',
  'Corrientes', 'Entre Ríos', 'Formosa', 'Jujuy', 'La Pampa', 'La Rioja', 'Mendoza', 'Misiones',
  'Neuquén', 'Río Negro', 'Salta', 'San Juan', 'San Luis', 'Santa Cruz', 'Santa Fe',
  'Santiago del Estero', 'Tierra del Fuego', 'Tucumán',
] as const;

export const UNKNOWN_PROVINCE = 'No especificada';

const ALIASES: Record<string, string> = {
  caba: 'Ciudad Autónoma de Buenos Aires',
  'capital federal': 'Ciudad Autónoma de Buenos Aires',
  'ciudad de buenos aires': 'Ciudad Autónoma de Buenos Aires',
  gba: 'Buenos Aires',
  'provincia de buenos aires': 'Buenos Aires',
};

function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

const BY_KEY = new Map<string, string>([
  ...PROVINCES.map((name): [string, string] => [fold(name), name]),
  ...Object.entries(ALIASES),
]);

/** Devuelve el nombre canónico, o el texto original si no es una provincia argentina. */
export function normalizeProvince(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return UNKNOWN_PROVINCE;
  return BY_KEY.get(fold(trimmed)) ?? trimmed;
}
