import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { chromium } from 'playwright';
import { describe, expect, it, vi } from 'vitest';
import { extractCards, findSectionLinks } from '../src/infrastructure/scraping/page-functions';
import { relay, startFilteringProxy } from '../src/infrastructure/security/filtering-proxy';

const HTML = `<html><body>
  <header><a href="/venta">Venta</a><a href="/alquiler">Alquiler</a></header>
  <main>
    <div class="card"><a href="/p/1"><img data-lazy="/1.jpg"></a><a href="/categoria/en-venta/">Venta</a><a href="#">fav</a><h2><a href="/p/1">Casa en venta</a></h2><p>U$S 90.000 - 3 dormitorios, patio</p></div>
    <div class="card"><a href="/p/2?utm_source=x"><h2>Departamento en alquiler</h2><p>$ 450.000 - 1 dormitorio, centro</p></a></div>
    <a href="https://otro.example.com/x">Alquiler en otro sitio con $ 1 y mucho texto de relleno aquí</a>
  </main>
  <div class="card"><a href="/p/2"><img src="http://"></a></div>
  <footer><a href="/contacto">Contacto y venta de propiedades, consultar $</a></footer>
</body></html>`;

describe('extracción en el navegador', () => {
  it('arma un bloque por aviso, con URL e imagen del DOM', async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      await page.route('**/*', (route) => route.fulfill({ contentType: 'text/html', body: HTML }));
      await page.goto('http://inmo.example.com/');
      await page.addScriptTag({ content: 'globalThis.__name = (fn) => fn' });
      expect(await page.evaluate(findSectionLinks)).toEqual({
        alquiler: 'http://inmo.example.com/alquiler',
        venta: 'http://inmo.example.com/venta',
      });
      const cards = await page.evaluate(extractCards, 10);
      expect(cards.map((c) => c.url)).toEqual(['http://inmo.example.com/p/1', 'http://inmo.example.com/p/2']);
      expect(cards[0]?.imageUrl).toBe('http://inmo.example.com/1.jpg');
      expect(cards[1]?.text).toContain('450.000');
    } finally {
      await browser.close();
    }
  });
});

describe('proxy anti-SSRF', () => {
  it('sobrevive a un status HTTP inválido', async () => {
    const res = { writeHead: () => { throw new RangeError('ERR_HTTP_INVALID_STATUS_CODE'); }, destroy: vi.fn() };
    const response = { statusCode: 0, headers: {}, destroy: vi.fn() };
    expect(() => relay(response as never, res as never)).not.toThrow();
    expect(res.destroy).toHaveBeenCalled();
  });

  it('Chromium no puede alcanzar la red local', async () => {
    let hits = 0;
    const internal = createServer((_req, res) => {
      hits += 1;
      res.end('secreto');
    });
    await new Promise<void>((done) => internal.listen(0, '127.0.0.1', done));
    const { port } = internal.address() as AddressInfo;
    const proxy = await startFilteringProxy();
    const browser = await chromium.launch({ proxy: { server: proxy.url, bypass: '<-loopback>' } });
    try {
      const page = await browser.newPage();
      for (const url of [`http://127.0.0.1:${port}/`, `http://localhost:${port}/`, 'http://127.0.0.1/']) {
        const response = await page.goto(url);
        expect(response?.status()).toBe(403);
      }
      expect(hits).toBe(0);
    } finally {
      await browser.close();
      await proxy.close();
      internal.close();
    }
  });
});
