import { AuthService } from './application/auth';
import { IngestSource } from './application/ingestion';
import { ContactedService, PropertySearchService } from './application/properties';
import type { Logger } from './domain/services';
import { GeminiExtractor } from './infrastructure/ai/gemini-extractor';
import { RequestQuota } from './infrastructure/ai/quota';
import type { Env } from './infrastructure/config/env';
import { ScrapeQueue } from './infrastructure/jobs/scrape-queue';
import type { Database } from './infrastructure/persistence/prisma';
import {
  PrismaContactedRepository, PrismaPropertyRepository, PrismaRefreshTokenRepository,
  PrismaSourceRepository, PrismaUserRepository,
} from './infrastructure/persistence/repositories';
import { PlaywrightScraper } from './infrastructure/scraping/playwright-scraper';
import { BcryptHasher, JwtTokenService } from './infrastructure/security/auth-services';
import { PublicUrlGuard } from './infrastructure/security/url-guard';
import { createApp } from './presentation/http/app';
import { AuthController, ContactedController, PropertyController } from './presentation/http/controllers';

/** Composition root: el único lugar que conoce las implementaciones concretas. */
export function buildContainer(env: Env, db: Database, logger: Logger) {
  const sources = new PrismaSourceRepository(db);
  const properties = new PrismaPropertyRepository(db);
  const guard = new PublicUrlGuard();
  const tokens = new JwtTokenService({
    accessSecret: env.JWT_SECRET,
    refreshSecret: env.JWT_REFRESH_SECRET,
    accessTtlMinutes: env.ACCESS_TOKEN_TTL_MINUTES,
    refreshTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
  });
  const extractor = new GeminiExtractor(
    { apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL, batchSize: env.GEMINI_BATCH_SIZE },
    new RequestQuota(env.GEMINI_RPM, env.GEMINI_DAILY_LIMIT),
  );
  const scraper = new PlaywrightScraper(guard, logger, env.MAX_LISTINGS_PER_PAGE);
  const ingest = new IngestSource(sources, properties, scraper, extractor, logger);
  const queue = new ScrapeQueue((id) => ingest.execute(id), logger);

  const auth = new AuthService(
    new PrismaUserRepository(db), new PrismaRefreshTokenRepository(db), new BcryptHasher(), tokens,
  );
  const controllers = {
    auth: new AuthController(auth),
    properties: new PropertyController(new PropertySearchService(properties)),
    contacted: new ContactedController(new ContactedService(new PrismaContactedRepository(db), properties)),
  };
  const app = createApp({ controllers, tokens, logger, allowedOrigin: env.ALLOWED_ORIGIN, trustProxy: env.TRUST_PROXY });
  return { app, queue, sources };
}
