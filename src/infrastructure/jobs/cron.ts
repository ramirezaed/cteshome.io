import cron from 'node-cron';
import type { SourceRepository } from '../../domain/repositories';
import type { Logger, ScrapeScheduler } from '../../domain/services';

export async function enqueueAll(sources: SourceRepository, scheduler: ScrapeScheduler): Promise<void> {
  for (const source of await sources.findAll()) scheduler.enqueue(source.id);
}

export function startCron(
  expression: string,
  sources: SourceRepository,
  scheduler: ScrapeScheduler,
  logger: Logger,
) {
  if (!cron.validate(expression)) throw new Error('SCRAPE_CRON inválido');
  return cron.schedule(expression, () => {
    enqueueAll(sources, scheduler).catch((error: unknown) => {
      logger.error({ error: String(error) }, 'No se pudo programar la sincronización');
    });
  });
}
