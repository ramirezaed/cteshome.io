# cteshome API

API REST de un buscador inmobiliario: Node.js + TypeScript + Express 5, PostgreSQL con Prisma,
scraping con Playwright y normalización con Gemini.

## Arquitectura

```
src/
├── domain/                  Entidades, reglas puras y puertos (sin dependencias externas)
│   ├── property.ts  entities.ts  province.ts  errors.ts
│   ├── repositories.ts      Interfaces de persistencia
│   └── services.ts          Interfaces de scraping, IA, tokens, hashing, URLs
├── application/             Casos de uso: auth, búsqueda, historial, ingesta
├── infrastructure/          Implementaciones de los puertos
│   ├── ai/                  Gemini (salida estructurada) y control de cuota
│   ├── config/              Variables de entorno validadas y logger
│   ├── jobs/                Cron y cola de scraping en memoria
│   ├── persistence/         Prisma
│   ├── scraping/            Playwright y extracción de tarjetas
│   └── security/            bcrypt, JWT, validación de URLs y proxy anti-SSRF
├── presentation/http/       Rutas, controladores, middlewares, esquemas Zod, OpenAPI
├── container.ts             Composition root
└── main.ts
prisma/                      schema.prisma, migraciones y seed de fuentes
tests/
```

Las dependencias apuntan hacia adentro: `application` solo conoce interfaces de `domain`.

### Flujo desacoplado

1. **Ingesta** (cron / cola): Playwright abre las secciones de alquiler y venta, quita
   scripts, estilos, SVG, header, footer y nav, y arma un bloque por aviso. Los bloques nuevos o
   modificados (hash) van a Gemini en lotes; el resultado se valida con Zod y se hace `upsert` por
   `url_original`.
2. **Búsqueda**: consulta solo PostgreSQL. Nunca ejecuta Playwright ni Gemini.

`url_original`, `imagen_url` y `fuente` se toman del DOM, no de la IA, para que no pueda inventarlos.

## Puesta en marcha con Docker

```bash
cp .env.example .env      # completar JWT_SECRET, JWT_REFRESH_SECRET y GEMINI_API_KEY
docker compose up --build
```

Secretos: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` (uno distinto para cada variable).

Al arrancar, el contenedor aplica las migraciones y carga las fuentes por defecto.

- API: `http://localhost:5000/api`
- Swagger: `http://localhost:5000/docs`
- Salud: `http://localhost:5000/health`

El puerto se publica solo en `127.0.0.1`. En producción poné un proxy inverso con HTTPS delante y
`TRUST_PROXY=1`.

## Desarrollo local

Requiere Node 22 y un PostgreSQL accesible en `DATABASE_URL`.

```bash
npm ci
npx playwright install chromium
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

Tests (`TEST_DATABASE_URL` debe ser una base **descartable** y migrada; se vacía):

```bash
npm run typecheck
TEST_DATABASE_URL=postgresql://... npm test   # sin la variable se omiten los de integración
```

En PowerShell: `$env:TEST_DATABASE_URL='postgresql://...'; npm test`.

## Endpoints

| Método | Ruta | Auth | Descripción |
|---|---|---|---|
| POST | `/api/auth/register` | — | `nombre, apellido, email, password` |
| POST | `/api/auth/login` | — | `email, password` |
| POST | `/api/auth/refresh` | cookie | Rota el refresh token |
| POST | `/api/auth/logout` | cookie | Revoca la sesión |
| GET | `/api/properties` | opcional | Búsqueda |
| GET / DELETE | `/api/contacted` | Bearer | Listar / vaciar historial |
| POST / DELETE | `/api/contacted/:id` | Bearer | Marcar / desmarcar |

Filtros de `/api/properties`: `operacion` (alquiler, venta, todos), `provincia`, `tipo_propiedad`
(casa, departamento, duplex, otro, todos), `habitaciones` (monoambiente, 1, 2, 3+),
`precio_max` + `moneda` (ARS, USD), `acepta_mascotas`, `acepta_ninos`, `acepta_estudiantes`
(true/false), `incluir_no_especificado`, `incluir_contactadas`, `page`, `limit` (máx. 100).

## Probar con curl

En PowerShell usá `curl.exe`; en bash, `curl`.

```bash
curl -c cookies.txt -H "Content-Type: application/json" \
  -d '{"nombre":"Ana","apellido":"Paz","email":"ana@example.com","password":"clave-segura-1"}' \
  http://localhost:5000/api/auth/register

TOKEN=...   # accessToken de la respuesta

curl "http://localhost:5000/api/properties?operacion=alquiler&provincia=corrientes&precio_max=600000&moneda=ARS"
curl -b cookies.txt -c cookies.txt -X POST http://localhost:5000/api/auth/refresh
curl -X POST -H "Authorization: Bearer $TOKEN" http://localhost:5000/api/contacted/<propertyId>
```

## Gemini

`gemini-2.5-flash` fue dado de baja y la API redirige esas llamadas a `gemini-3.5-flash-lite`, que
es el valor por defecto de `GEMINI_MODEL`. Ajustá `GEMINI_RPM` y `GEMINI_DAILY_LIMIT` a los límites
que muestre tu cuenta en AI Studio. Sin `GEMINI_API_KEY` la API funciona pero no sincroniza.

## Fuentes por defecto

| Fuente | Estado al 29/12/2026 (extracción sin IA) |
|---|---|
| seoaneriera.com | Funciona |
| sotosinmobiliaria.com.ar | Funciona |
| remax.com.ar | Funciona |
| mahlerpropiedades.com.ar | Funciona (tuvo un corte transitorio) |
| cohenycohen.com.ar | Funciona |
| city7inmobiliaria.com | Funciona |
| argenprop.com | **Bloquea clientes automatizados (HTTP 403)**; no se evade |

Antes de usarlo en producción revisá los términos de uso de cada sitio.

## Notas sobre el frontend

- La cookie es `SameSite=Strict`: el frontend y la API deben ser del mismo *site*
  (p. ej. `app.midominio.com` y `api.midominio.com`).
- El cliente debe usar `credentials: 'include'` y guardar el access token en memoria.
- Reutilizar un refresh token ya usado cierra todas las sesiones: el cliente no debe lanzar dos
  `/refresh` en paralelo.

## Limitaciones conocidas

- Solo se lee la primera página de cada listado (con scroll), hasta `MAX_LISTINGS_PER_PAGE`.
- Se extrae del listado, no de la ficha: mascotas, niños y estudiantes suelen quedar
  `no_especificado`.
- No se eliminan los avisos que desaparecen del sitio (`lastSeenAt` permite agregarlo).
- `habitaciones` es `null` cuando el aviso no lo informa.
- La cola, la cuota de Gemini y el rate limit viven en memoria: pensado para una sola instancia.
  Cada reinicio pone a cero el contador diario.

## Seguridad

Solo se procesan las fuentes del seed: los usuarios no pueden agregar URLs. Chromium corre sin
sandbox y todo su tráfico sale por un proxy que bloquea la red interna.
