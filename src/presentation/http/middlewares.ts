import cors from 'cors';
import type { ErrorRequestHandler, Request, RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z, ZodError } from 'zod';
import { DomainError, type ErrorCode } from '../../domain/errors';
import type { Logger, TokenService } from '../../domain/services';

export interface Validated<B = unknown, Q = unknown, P = unknown> {
  body: B;
  query: Q;
  params: P;
}

type Schemas = Partial<Record<keyof Validated, z.ZodType>>;

/** Deja la entrada validada en `res.locals.input` (req.query es de solo lectura en Express 5). */
export function validate(schemas: Schemas): RequestHandler {
  return (req, res, next) => {
    const input: Record<string, unknown> = {};
    for (const [part, schema] of Object.entries(schemas)) {
      input[part] = schema.parse(req[part as keyof Validated] ?? {});
    }
    res.locals.input = input;
    next();
  };
}

function bearer(req: Request): string | undefined {
  const [scheme, token] = req.headers.authorization?.split(' ') ?? [];
  return scheme === 'Bearer' ? token : undefined;
}

export const requireAuth = (tokens: TokenService): RequestHandler => (req, res, next) => {
  const token = bearer(req);
  if (!token) throw new DomainError('UNAUTHORIZED', 'Falta el access token');
  res.locals.userId = tokens.verifyAccess(token);
  next();
};

/** Anónimo si no hay cabecera; un token inválido sí se rechaza, para que el cliente refresque. */
export const optionalAuth = (tokens: TokenService): RequestHandler => (req, res, next) => {
  if (req.headers.authorization) return requireAuth(tokens)(req, res, next);
  next();
};

export function strictCors(allowedOrigin: string): RequestHandler[] {
  const guard: RequestHandler = (req, _res, next) => {
    const origin = req.headers.origin;
    // Sin Origin no es un navegador cross-site; el mismo host es Swagger UI.
    const sameHost = origin && URL.canParse(origin) && new URL(origin).host === req.headers.host;
    if (origin && origin !== allowedOrigin && !sameHost) {
      throw new DomainError('FORBIDDEN', 'Origen no permitido');
    }
    next();
  };
  return [guard, cors({ origin: allowedOrigin, credentials: true })];
}

export function limiter(windowMinutes: number, limit: number): RequestHandler {
  return rateLimit({
    windowMs: windowMinutes * 60_000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED', message: 'Demasiadas solicitudes, probá más tarde' } },
  });
}

const STATUS: Record<ErrorCode, number> = {
  VALIDATION: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
};

export const errorHandler = (logger: Logger): ErrorRequestHandler => (error, req, res, _next) => {
  if (error instanceof ZodError) {
    const details = error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    res.status(400).json({ error: { code: 'VALIDATION', message: 'Datos inválidos', details } });
    return;
  }
  if (error instanceof DomainError) {
    res.status(STATUS[error.code]).json({ error: { code: error.code, message: error.message } });
    return;
  }
  // Errores de body-parser (JSON mal formado, payload grande).
  if (typeof error?.status === 'number' && error.status < 500) {
    res.status(error.status).json({ error: { code: 'BAD_REQUEST', message: 'Solicitud inválida' } });
    return;
  }
  logger.error({ method: req.method, path: req.path, error: String(error?.stack ?? error) }, 'Error no controlado');
  res.status(500).json({ error: { code: 'INTERNAL', message: 'Error interno' } });
};
