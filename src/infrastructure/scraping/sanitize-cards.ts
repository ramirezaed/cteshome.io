import { z } from 'zod';
import type { RawCard } from './page-functions';

const webUrl = z.url({ protocol: /^https?$/ }).max(2000);
const cardSchema = z.object({ url: webUrl, imageUrl: webUrl.nullable().catch(null), text: z.string() });
const site = (url: string) => new URL(url).hostname.replace(/^www\./, '');

/**
 * La página puede falsificar el resultado de la extracción: acá se exige que cada
 * aviso sea http(s) y del mismo sitio que se pidió, y se acotan cantidad y tamaño.
 */
export function sanitizeCards(raw: unknown, requestedUrl: string, limit: number, maxText = 1500): RawCard[] {
  if (!Array.isArray(raw)) return [];
  const cards: RawCard[] = [];
  for (const item of raw) {
    const parsed = cardSchema.safeParse(item);
    if (!parsed.success || site(parsed.data.url) !== site(requestedUrl)) continue;
    cards.push({ ...parsed.data, text: parsed.data.text.slice(0, maxText) });
    if (cards.length >= limit) break;
  }
  return cards;
}
