import { Router, type RequestHandler } from 'express';
import type { z } from 'zod';
import type { TokenService } from '../../domain/services';
import type { AuthController, ContactedController, PropertyController } from './controllers';
import { limiter, optionalAuth, requireAuth, validate } from './middlewares';
import * as S from './schemas';

export interface Controllers {
  auth: AuthController;
  properties: PropertyController;
  contacted: ContactedController;
}

type Method = 'get' | 'post' | 'delete';
type Auth = 'none' | 'optional' | 'required';

/** Tabla única de endpoints: de acá salen el router y la documentación OpenAPI. */
export interface Endpoint {
  method: Method;
  path: string;
  tag: string;
  summary: string;
  auth: Auth;
  status: number;
  body?: z.ZodObject;
  query?: z.ZodObject;
  params?: z.ZodObject;
  limit?: RequestHandler;
  handler: RequestHandler;
}

export function endpoints(c: Controllers): Endpoint[] {
  const credentials = limiter(15, 10);
  const session = limiter(15, 60);
  return [
    { method: 'post', path: '/auth/register', tag: 'Auth', summary: 'Crear cuenta', auth: 'none', status: 201, body: S.registerSchema, limit: credentials, handler: c.auth.register },
    { method: 'post', path: '/auth/login', tag: 'Auth', summary: 'Iniciar sesión', auth: 'none', status: 200, body: S.loginSchema, limit: credentials, handler: c.auth.login },
    { method: 'post', path: '/auth/refresh', tag: 'Auth', summary: 'Renovar tokens (usa la cookie)', auth: 'none', status: 200, limit: session, handler: c.auth.refresh },
    { method: 'post', path: '/auth/logout', tag: 'Auth', summary: 'Cerrar sesión', auth: 'none', status: 204, limit: session, handler: c.auth.logout },
    { method: 'get', path: '/properties', tag: 'Propiedades', summary: 'Buscar propiedades', auth: 'optional', status: 200, query: S.searchSchema, handler: c.properties.search },
    { method: 'get', path: '/contacted', tag: 'Historial', summary: 'Listar contactadas', auth: 'required', status: 200, query: S.paginationSchema, handler: c.contacted.list },
    { method: 'post', path: '/contacted/:id', tag: 'Historial', summary: 'Marcar como contactada', auth: 'required', status: 204, params: S.idParamsSchema, handler: c.contacted.mark },
    { method: 'delete', path: '/contacted/:id', tag: 'Historial', summary: 'Desmarcar una', auth: 'required', status: 204, params: S.idParamsSchema, handler: c.contacted.remove },
    { method: 'delete', path: '/contacted', tag: 'Historial', summary: 'Vaciar historial', auth: 'required', status: 200, handler: c.contacted.clear },
  ];
}

export function buildRouter(list: Endpoint[], tokens: TokenService): Router {
  const router = Router();
  const auth = { none: [], optional: [optionalAuth(tokens)], required: [requireAuth(tokens)] };
  for (const e of list) {
    const schemas = { ...(e.body && { body: e.body }), ...(e.query && { query: e.query }), ...(e.params && { params: e.params }) };
    router[e.method](e.path, ...auth[e.auth], ...(e.limit ? [e.limit] : []), validate(schemas), e.handler);
  }
  return router;
}
