import 'dotenv/config';
import { createPrismaClient } from '../src/infrastructure/persistence/prisma';

/**
 * Las URLs de listados se verificaron contra cada sitio. Donde quedan vacías, el
 * scraper intenta descubrirlas desde la portada.
 */
const DEFAULT_SOURCES = [
  {
    url: 'https://seoaneriera.com/',
    rentUrl: 'https://seoaneriera.com/propiedades.aspx?operacion=Alquiler',
    saleUrl: 'https://seoaneriera.com/propiedades.aspx?operacion=Venta',
  },
  // Argenprop responde 403 a clientes automatizados: queda cargada, sin evadir el bloqueo.
  { url: 'https://argenprop.com/' },
  {
    url: 'https://sotosinmobiliaria.com.ar/',
    rentUrl: 'https://www.sotosinmobiliaria.com.ar/Alquiler',
    saleUrl: 'https://www.sotosinmobiliaria.com.ar/Venta',
  },
  {
    url: 'https://remax.com.ar/',
    rentUrl: 'https://www.remax.com.ar/alquilar-propiedades',
    saleUrl: 'https://www.remax.com.ar/comprar-propiedades',
  },
  {
    url: 'https://mahlerpropiedades.com.ar/',
    rentUrl: 'https://www.mahlerpropiedades.com.ar/categoria/en-alquiler/',
    saleUrl: 'https://www.mahlerpropiedades.com.ar/categoria/en-venta/',
  },
  {
    url: 'https://cohenycohen.com.ar/',
    rentUrl: 'https://www.cohenycohen.com.ar/properties/operation/forRent',
    saleUrl: 'https://www.cohenycohen.com.ar/properties/operation/forSale',
  },
  {
    url: 'https://city7inmobiliaria.com/',
    rentUrl: 'https://www.city7inmobiliaria.com/alquileres',
    saleUrl: 'https://www.city7inmobiliaria.com/ventas',
  },
];

async function main(): Promise<void> {
  const prisma = createPrismaClient(process.env.DATABASE_URL ?? '');
  try {
    for (const source of DEFAULT_SOURCES) {
      const data = { ...source, name: new URL(source.url).hostname };
      await prisma.source.upsert({ where: { url: source.url }, create: data, update: data });
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
