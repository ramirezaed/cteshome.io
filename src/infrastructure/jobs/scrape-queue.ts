import type { Logger, ScrapeScheduler } from '../../domain/services';

/** Cola en memoria: un scraping a la vez, sin duplicados pendientes. */
export class ScrapeQueue implements ScrapeScheduler {
  private readonly pending = new Set<string>();
  private running: Promise<void> | null = null;

  constructor(
    private readonly handle: (sourceId: string) => Promise<unknown>,
    private readonly logger: Logger,
  ) {}

  enqueue(sourceId: string): void {
    this.pending.add(sourceId);
    this.running ??= this.drain().finally(() => (this.running = null));
  }

  onIdle(): Promise<void> {
    return this.running ?? Promise.resolve();
  }

  private async drain(): Promise<void> {
    // Cede el turno para que `running` quede asignado antes de procesar.
    await Promise.resolve();
    for (const sourceId of this.pending) {
      this.pending.delete(sourceId);
      try {
        await this.handle(sourceId);
      } catch (error) {
        this.logger.error({ sourceId, error: String(error) }, 'Falló la sincronización');
      }
    }
  }
}
