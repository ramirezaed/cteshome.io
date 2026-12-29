import { createHash } from 'node:crypto';
import type { ListingBlock, Source } from '../domain/entities';
import type { PropertyRepository, SourceRepository } from '../domain/repositories';
import type { ListingScraper, Logger, PropertyExtractor } from '../domain/services';

export function hashBlock(block: ListingBlock): string {
  return createHash('sha256')
    .update(JSON.stringify([block.text, block.imageUrl, block.operationHint]))
    .digest('hex');
}

export interface IngestionSummary {
  found: number;
  unchanged: number;
  saved: number;
}

export class IngestSource {
  constructor(
    private readonly sources: SourceRepository,
    private readonly properties: PropertyRepository,
    private readonly scraper: ListingScraper,
    private readonly extractor: PropertyExtractor,
    private readonly logger: Logger,
  ) {}

  async execute(sourceId: string): Promise<IngestionSummary | null> {
    const source = await this.sources.findById(sourceId);
    if (!source) return null;

    const blocks = await this.scraper.scrape(source);
    const pending = await this.skipUnchanged(blocks);
    let saved = 0;
    // Se persiste lote a lote: si se agota la cuota, lo ya procesado queda guardado.
    for (let i = 0; i < pending.length; i += this.extractor.batchSize) {
      saved += await this.processBatch(pending.slice(i, i + this.extractor.batchSize), source);
    }
    await this.sources.markScraped(source.id, new Date());

    const summary = { found: blocks.length, unchanged: blocks.length - pending.length, saved };
    this.logger.info({ source: source.url, ...summary }, 'Fuente sincronizada');
    return summary;
  }

  /** Los avisos idénticos a la última corrida no vuelven a gastar cuota de IA. */
  private async skipUnchanged(blocks: ListingBlock[]): Promise<ListingBlock[]> {
    const hashes = await this.properties.findHashes(blocks.map((b) => b.url));
    const unchanged = new Set(blocks.filter((b) => hashes.get(b.url) === hashBlock(b)));
    await this.properties.touch([...unchanged].map((b) => b.url));
    return blocks.filter((b) => !unchanged.has(b));
  }

  private async processBatch(blocks: ListingBlock[], source: Source): Promise<number> {
    const results = await this.extractor.extract(blocks);
    let saved = 0;
    for (const [index, block] of blocks.entries()) {
      const details = results[index];
      if (details === null) await this.properties.ignore(block.url, hashBlock(block));
      if (!details) continue;
      await this.properties.upsert({
          ...details,
          url_original: block.url,
          imagen_url: block.imageUrl,
          fuente: new URL(source.url).hostname.replace(/^www\./, ''),
          contentHash: hashBlock(block),
      });
      saved += 1;
    }
    return saved;
  }
}
