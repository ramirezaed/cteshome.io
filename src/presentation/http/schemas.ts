import { extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import { CURRENCIES, OPERATIONS, PROPERTY_TYPES } from '../../domain/property';

extendZodWithOpenApi(z);

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
const name = z.string().trim().min(1).max(80);

export const registerSchema = z.strictObject({
  nombre: name,
  apellido: name,
  email,
  // bcrypt ignora todo lo que pase de 72 bytes.
  password: z.string().min(8).refine((p) => Buffer.byteLength(p) <= 72, 'Máximo 72 bytes'),
});

export const loginSchema = z.strictObject({ email, password: z.string().min(1).max(200) });

const boolean = z.enum(['true', 'false']).transform((v) => v === 'true');
const page = z.coerce.number().int().min(1).max(10_000).default(1);
const limit = z.coerce.number().int().min(1).max(100).default(20);
/** "todos" equivale a no filtrar. */
const orAll = <T extends readonly [string, ...string[]]>(values: T) =>
  z.enum([...values, 'todos']).optional().transform((v) => (v === 'todos' ? undefined : (v as T[number] | undefined)));

export const searchSchema = z
  .object({
    operacion: orAll(OPERATIONS),
    provincia: z.string().trim().min(1).max(80).optional(),
    tipo_propiedad: orAll(PROPERTY_TYPES),
    habitaciones: z
      .enum(['monoambiente', '0', '1', '2', '3', '3+'])
      .optional()
      .transform((v) => (v === undefined ? undefined : v === 'monoambiente' ? 0 : Number.parseInt(v, 10))),
    precio_max: z.coerce.number().positive().optional(),
    moneda: z.enum(CURRENCIES).exclude(['NO_ESPECIFICADO']).optional(),
    acepta_mascotas: boolean.optional(),
    acepta_ninos: boolean.optional(),
    acepta_estudiantes: boolean.optional(),
    incluir_no_especificado: boolean.default(false),
    incluir_contactadas: boolean.default(false),
    page,
    limit,
  })
  .refine((q) => q.precio_max === undefined || q.moneda !== undefined, {
    message: 'precio_max requiere indicar moneda',
    path: ['moneda'],
  });

export const paginationSchema = z.object({ page, limit });
export const idParamsSchema = z.object({ id: z.uuid() });
