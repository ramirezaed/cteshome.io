/* Funciones que se ejecutan DENTRO del navegador: deben ser autocontenidas. */

export interface RawCard {
  url: string;
  imageUrl: string | null;
  text: string;
}

export interface SectionLinks {
  alquiler: string | null;
  venta: string | null;
}

/** Busca en la portada los enlaces a las secciones de alquiler y venta del mismo sitio. */
export function findSectionLinks(): SectionLinks {
  const site = (host: string) => host.replace(/^www\./, '');
  const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]')).filter(
    (a) => a.protocol.startsWith('http') && site(a.hostname) === site(location.hostname),
  );
  const rank = (a: HTMLAnchorElement, pattern: RegExp) => (pattern.test(a.getAttribute('href') ?? '') ? 0 : 1);
  const first = (pattern: RegExp) =>
    links
      .filter((a) => (a.textContent ?? '').trim().length <= 30) // texto de menú, no de aviso
      .filter((a) => pattern.test(`${a.getAttribute('href')} ${a.textContent}`))
      // Primero los que lo dicen en la URL ('Casa en venta' suele ser un aviso); luego el más corto.
      .sort((a, b) => rank(a, pattern) - rank(b, pattern) || a.href.length - b.href.length)[0]?.href ?? null;
  return { alquiler: first(/alquil|forrent/i), venta: first(/venta|comprar|forsale/i) };
}

/**
 * Limpia el DOM y arma un bloque por aviso: la "tarjeta" es el ancestro más grande
 * del enlace de detalle que no incluye enlaces a otro aviso.
 */
export function extractCards(limit: number): RawCard[] {
  document
    .querySelectorAll('script, style, svg, noscript, iframe, header, footer, nav')
    .forEach((node) => node.remove());

  const MAX_CARD_TEXT = 1500;
  const site = (host: string) => host.replace(/^www\./, '');
  const clean = (value: string) => value.replace(/\s+/g, ' ').trim();
  const identity = (a: HTMLAnchorElement): string | null => {
    if (!a.protocol.startsWith('http') || site(a.hostname) !== site(location.hostname)) return null;
    const url = new URL(a.href);
    url.hash = '';
    // La propia página ('#') y las taxonomías (categoría, tipo…) no son avisos: no delimitan tarjetas.
    const here = location.href.split('#')[0];
    if (url.toString() === here || /\/(categoria|category|tipo|tag|etiqueta|estado|ciudad|barrio)\//i.test(url.pathname)) return null;
    Array.from(url.searchParams.keys())
      .filter((key) => /^(utm_|fbclid|gclid)/i.test(key))
      .forEach((key) => url.searchParams.delete(key));
    return url.toString();
  };
  const linksInside = (node: Element) => {
    const anchors = Array.from(node.querySelectorAll<HTMLAnchorElement>('a[href]'));
    if (node instanceof HTMLAnchorElement) anchors.push(node);
    return new Set(anchors.map(identity).filter(Boolean));
  };
  // Fotos diferidas (data-*) o puestas como fondo; los íconos SVG y los data: no cuentan.
  const photoUrl = (src: string | null | undefined) =>
    src && !src.startsWith('data:') && !/\.svg(\?|$)/i.test(src) && URL.canParse(src, location.href) ? new URL(src, location.href).toString() : null;
  const imageOf = (card: Element): string | null => {
    for (const node of Array.from(card.querySelectorAll<HTMLElement>('img, [style*="background"]'))) {
      const candidates =
        node instanceof HTMLImageElement
          ? ['data-lazy', 'data-lazy-src', 'data-src', 'src'].map((name) => node.getAttribute(name))
          : [/url\(["']?([^"')]+)/.exec(node.style.backgroundImage)?.[1]];
      for (const candidate of candidates) {
        const url = photoUrl(candidate);
        if (url) return url;
      }
    }
    return null;
  };

  const cards = new Map<string, RawCard>();
  for (const anchor of Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
    const url = identity(anchor);
    if (!url || cards.has(url)) continue;
    let card: Element = anchor;
    while (card.parentElement && card.parentElement !== document.body) {
      const parent = card.parentElement;
      if (linksInside(parent).size > 1 || clean(parent.innerText).length > MAX_CARD_TEXT) break;
      card = parent;
    }
    const text = clean((card as HTMLElement).innerText).slice(0, MAX_CARD_TEXT);
    const looksLikeListing = /\$|u\$[sd]|usd|consultar|dorm|ambiente|m²|alquil|venta/i.test(text);
    if (text.length < 30 || !looksLikeListing) continue;
    cards.set(url, { url, imageUrl: imageOf(card), text });
    if (cards.size >= limit) break;
  }
  return Array.from(cards.values());
}
