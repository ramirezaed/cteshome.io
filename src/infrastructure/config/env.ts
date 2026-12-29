import { z } from 'zod';

const flag = z.enum(['true', 'false']).default('false').transform((v) => v === 'true');

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().int().positive().default(5000),
    DATABASE_URL: z.string().min(1),
    GEMINI_API_KEY: z.string().default(''),
    GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
    GEMINI_RPM: z.coerce.number().int().positive().default(10),
    GEMINI_DAILY_LIMIT: z.coerce.number().int().positive().default(200),
    GEMINI_BATCH_SIZE: z.coerce.number().int().min(1).max(40).default(15),
    JWT_SECRET: z.string().min(32),
    JWT_REFRESH_SECRET: z.string().min(32),
    ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().positive().default(15),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
    ALLOWED_ORIGIN: z.url().transform((v) => new URL(v).origin),
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
    SCRAPE_CRON: z.string().default('0 */12 * * *'),
    SCRAPE_ON_STARTUP: flag,
    MAX_LISTINGS_PER_PAGE: z.coerce.number().int().positive().default(40),
  })
  .refine((e) => e.JWT_SECRET !== e.JWT_REFRESH_SECRET, {
    message: 'JWT_SECRET y JWT_REFRESH_SECRET deben ser distintos',
    path: ['JWT_REFRESH_SECRET'],
  });

export type Env = z.infer<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = schema.safeParse(source);
  if (result.success) return result.data;
  // Solo nombres y motivos: nunca los valores.
  const issues = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
  throw new Error(`Variables de entorno inválidas -> ${issues.join('; ')}`);
}
