import { OpenAPIRegistry, OpenApiGeneratorV3, type RouteConfig } from '@asteasolutions/zod-to-openapi';
import type { Endpoint } from './routes';

function toRoute(e: Endpoint): RouteConfig {
  return {
    method: e.method,
    path: `/api${e.path.replace(/:(\w+)/g, '{$1}')}`,
    tags: [e.tag],
    summary: e.summary,
    security: e.auth === 'none' ? [] : e.auth === 'optional' ? [{}, { bearer: [] }] : [{ bearer: [] }],
    request: {
      params: e.params,
      query: e.query,
      body: e.body && { content: { 'application/json': { schema: e.body } } },
    },
    responses: {
      [e.status]: { description: 'OK' },
      400: { description: 'Datos inválidos' },
      ...(e.auth !== 'none' && { 401: { description: 'No autenticado' } }),
      ...(e.limit && { 429: { description: 'Límite de solicitudes' } }),
    },
  };
}

export function buildOpenApiDocument(list: Endpoint[]) {
  const registry = new OpenAPIRegistry();
  registry.registerComponent('securitySchemes', 'bearer', { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' });
  for (const endpoint of list) registry.registerPath(toRoute(endpoint));
  return new OpenApiGeneratorV3(registry.definitions).generateDocument({
    openapi: '3.0.3',
    info: { title: 'cteshome API', version: '1.0.0', description: 'Buscador inmobiliario' },
  });
}
