import { chromium, errors, type BrowserContext, type Page } from 'playwright';
import type { ListingBlock, Source } from '../../domain/entities';
import type { Operation } from '../../domain/property';
import type { ListingScraper, Logger, UrlGuard } from '../../domain/services';
import { startFilteringProxy } from '../security/filtering-proxy';
import { extractCards, findSectionLinks } from './page-functions';
import { sanitizeCards } from './sanitize-cards';
import { withDeadline } from './deadline';

const USER_AGENT = 'Mozilla/5.0 (compatible; PropertySearchBot/1.0)';
const NAVIGATION_TIMEOUT_MS = 45_000;
const IDLE_TIMEOUT_MS = 15_000;
const SCROLL_STEPS = 6;
const SCRAPE_DEADLINE_MS = 3 * 60_000;

interface Target {
  url: string;
  operation: Operation | null;
}

export class PlaywrightScraper implements ListingScraper {
  constructor(
    private readonly guard: UrlGuard,
    private readonly logger: Logger,
    private readonly maxListingsPerPage: number,
  ) {}

  async scrape(source: Source): Promise<ListingBlock[]> {
    const proxy = await startFilteringProxy();
    const browser = await chromium.launch({
      proxy: { server: proxy.url, bypass: '<-loopback>' },
      // WebRTC podría abrir conexiones UDP por fuera del proxy.
      args: ['--force-webrtc-ip-handling-policy=disable_non_proxied_udp'],
    });
    try {
      const context = await browser.newContext({ userAgent: USER_AGENT, serviceWorkers: 'block', acceptDownloads: false });
      context.on('page', (page) => page.on('popup', (popup) => void popup.close().catch(() => {})));
      // tsx/esbuild envuelve funciones en `__name`, que no existe en la página.
      await context.addInitScript('globalThis.__name = (fn) => fn');
      const work = async () => this.scrapeTargets(context, await this.targetsOf(context, source));
      // Un bucle infinito en la página no puede frenar la cola: al vencer se cierra el navegador.
      return await withDeadline(work(), SCRAPE_DEADLINE_MS);
    } finally {
      await browser.close();
      await proxy.close();
    }
  }

  private async targetsOf(context: BrowserContext, source: Source): Promise<Target[]> {
    let links = { alquiler: source.rentUrl, venta: source.saleUrl };
    if (!links.alquiler && !links.venta) {
      links = await this.visit(context, source.url, (page) => page.evaluate(findSectionLinks));
    }
    const targets: Target[] = [];
    if (links.alquiler) targets.push({ url: links.alquiler, operation: 'alquiler' });
    if (links.venta) targets.push({ url: links.venta, operation: 'venta' });
    return targets.length > 0 ? targets : [{ url: source.url, operation: null }];
  }

  private async scrapeTargets(context: BrowserContext, targets: Target[]): Promise<ListingBlock[]> {
    const blocks = new Map<string, ListingBlock>();
    let failures = 0;
    for (const { url, operation } of targets) {
      try {
        const cards = await this.visit(context, url, async (page) => {
          await scrollToLoad(page);
          return sanitizeCards(await page.evaluate(extractCards, this.maxListingsPerPage), url, this.maxListingsPerPage);
        });
        for (const card of cards) blocks.set(card.url, { ...card, operationHint: operation });
        this.logger.info({ url, cards: cards.length }, 'Página extraída');
      } catch (error) {
        failures += 1;
        this.logger.warn({ url, error: String(error) }, 'No se pudo extraer la página');
      }
    }
    if (failures === targets.length) throw new Error('Ninguna sección de la fuente pudo extraerse');
    return Array.from(blocks.values());
  }

  private async visit<T>(context: BrowserContext, url: string, read: (page: Page) => Promise<T>): Promise<T> {
    await this.guard.assertPublic(url);
    const page = await context.newPage();
    try {
      const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: NAVIGATION_TIMEOUT_MS });
      if (!response?.ok()) throw new Error(`HTTP ${response?.status() ?? 'sin respuesta'}`);
      await waitForIdle(page);
      return await read(page);
    } finally {
      await page.close();
    }
  }
}

/** Hay sitios con tráfico continuo que nunca quedan inactivos: se sigue con lo cargado. */
async function waitForIdle(page: Page): Promise<void> {
  try {
    await page.waitForLoadState('networkidle', { timeout: IDLE_TIMEOUT_MS });
  } catch (error) {
    if (!(error instanceof errors.TimeoutError)) throw error;
  }
}

/** Dispara la carga diferida de tarjetas e imágenes. */
async function scrollToLoad(page: Page): Promise<void> {
  for (let step = 0; step < SCROLL_STEPS; step += 1) {
    await page.mouse.wheel(0, 2500);
    await page.waitForTimeout(400);
  }
  await waitForIdle(page);
}
