import { buildContainer } from './container';
import { loadEnv } from './infrastructure/config/env';
import { logger } from './infrastructure/config/logger';
import { enqueueAll, startCron } from './infrastructure/jobs/cron';
import { createPrismaClient } from './infrastructure/persistence/prisma';

async function main(): Promise<void> {
  const env = loadEnv();
  const db = createPrismaClient(env.DATABASE_URL);
  const { app, queue, sources } = buildContainer(env, db, logger);

  const server = app.listen(env.PORT, () => logger.info({ port: env.PORT }, 'API escuchando'));

  // Sin API key no tiene sentido navegar: la extracción fallaría siempre.
  const canIngest = env.GEMINI_API_KEY !== '';
  if (!canIngest) logger.warn({}, 'GEMINI_API_KEY vacía: la sincronización periódica queda desactivada');
  const task = canIngest ? startCron(env.SCRAPE_CRON, sources, queue, logger) : null;
  if (canIngest && env.SCRAPE_ON_STARTUP) await enqueueAll(sources, queue);

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Apagando');
    await task?.stop();
    server.close();
    await db.$disconnect();
    process.exit(0);
  };
  process.once('SIGTERM', (s) => void shutdown(s));
  process.once('SIGINT', (s) => void shutdown(s));
}

main().catch((error: unknown) => {
  logger.error({ error: String(error) }, 'No se pudo iniciar');
  process.exit(1);
});
