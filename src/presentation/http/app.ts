import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import type { Logger, TokenService } from '../../domain/services';
import { errorHandler, strictCors } from './middlewares';
import { buildOpenApiDocument } from './openapi';
import { buildRouter, endpoints, type Controllers } from './routes';

export interface AppDependencies {
  controllers: Controllers;
  tokens: TokenService;
  logger: Logger;
  allowedOrigin: string;
  trustProxy: number;
}

export function createApp(deps: AppDependencies) {
  const app = express();
  const list = endpoints(deps.controllers);
  app.set('trust proxy', deps.trustProxy);
  // Sin `upgrade-insecure-requests` Swagger UI funciona también por HTTP en local.
  app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } } }));
  app.get('/health', (_req, res) => void res.json({ status: 'ok' }));
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(buildOpenApiDocument(list)));
  app.use(...strictCors(deps.allowedOrigin));
  app.use(express.json({ limit: '20kb' }), cookieParser());
  app.use('/api', buildRouter(list, deps.tokens));
  app.use((_req, res) => void res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Ruta inexistente' } }));
  app.use(errorHandler(deps.logger));
  return app;
}
