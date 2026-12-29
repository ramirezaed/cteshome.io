import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // `generate` no necesita conexión: el build de Docker corre sin DATABASE_URL.
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
