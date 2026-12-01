/**
 * Local API documentation server.
 *
 * Serves Swagger UI for the OpenAPI contract at apps/api/openapi/openapi.yaml, so the contract can
 * be read and tried out ("Try it out" sends real requests) against a running API.
 *
 * This is developer tooling. It runs as a separate process and does not import or change the API.
 *
 *   npm run docs                                   → http://localhost:3200/docs
 *   DOCS_PORT=4000 npm run docs                    → choose another port for the docs
 *   API_BASE_URL=http://localhost:4100 npm run docs → point "Try it out" at another API instance
 *
 * The spec file is read on every request, so edits show up on a browser refresh.
 */
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import path from 'node:path'
import { parse } from 'yaml'

const DOCS_PORT = Number(process.env.DOCS_PORT ?? 3200)
const API_BASE_URL = process.env.API_BASE_URL ?? 'http://localhost:3100'
const SPEC_PATH = path.resolve(__dirname, '../apps/api/openapi/openapi.yaml')
const SWAGGER_UI_DIR = path.dirname(require.resolve('swagger-ui-dist/package.json'))

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.yaml': 'application/yaml; charset=utf-8',
}

// Replaces the swagger-initializer.js that ships with swagger-ui-dist (which loads the Petstore demo).
const SWAGGER_INITIALIZER = `window.onload = () => {
  window.ui = SwaggerUIBundle({
    url: '/openapi.json',
    dom_id: '#swagger-ui',
    presets: [SwaggerUIBundle.presets.apis, SwaggerUIStandalonePreset],
    layout: 'StandaloneLayout',
    deepLinking: true,
    persistAuthorization: true,
    displayRequestDuration: true,
    tryItOutEnabled: true,
    filter: true,
  })
}
`

interface OpenApiServer {
  url: string
  description?: string
}

interface OpenApiDocument {
  servers?: OpenApiServer[]
  [key: string]: unknown
}

function isOpenApiDocument(value: unknown): value is OpenApiDocument {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && 'openapi' in value
}

async function loadSpec(): Promise<OpenApiDocument> {
  const parsed: unknown = parse(await readFile(SPEC_PATH, 'utf8'))
  if (!isOpenApiDocument(parsed)) {
    throw new Error(`${SPEC_PATH} is not an OpenAPI document`)
  }
  // Point "Try it out" at the API this docs server was started for.
  return { ...parsed, servers: [{ url: API_BASE_URL, description: 'API under test' }] }
}

function send(res: ServerResponse, status: number, contentType: string, body: string | Buffer): void {
  res.writeHead(status, { 'Content-Type': contentType, 'Cache-Control': 'no-store' })
  res.end(body)
}

async function sendSwaggerAsset(res: ServerResponse, requestedPath: string): Promise<void> {
  // basename() keeps requests inside the swagger-ui-dist folder (no ../ traversal).
  const fileName = path.basename(requestedPath) || 'index.html'
  const contentType = CONTENT_TYPES[path.extname(fileName)]
  if (!contentType) {
    send(res, 404, 'text/plain; charset=utf-8', 'Not found')
    return
  }
  if (fileName === 'swagger-initializer.js') {
    send(res, 200, contentType, SWAGGER_INITIALIZER)
    return
  }
  try {
    send(res, 200, contentType, await readFile(path.join(SWAGGER_UI_DIR, fileName)))
  } catch {
    send(res, 404, 'text/plain; charset=utf-8', 'Not found')
  }
}

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const { pathname } = new URL(req.url ?? '/', `http://localhost:${DOCS_PORT}`)

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    send(res, 405, 'text/plain; charset=utf-8', 'Method not allowed')
    return
  }
  if (pathname === '/' || pathname === '/docs') {
    res.writeHead(302, { Location: '/docs/' })
    res.end()
    return
  }
  if (pathname === '/openapi.json') {
    send(res, 200, CONTENT_TYPES['.json'], JSON.stringify(await loadSpec(), null, 2))
    return
  }
  if (pathname === '/openapi.yaml') {
    send(res, 200, CONTENT_TYPES['.yaml'], await readFile(SPEC_PATH, 'utf8'))
    return
  }
  if (pathname.startsWith('/docs/')) {
    await sendSwaggerAsset(res, pathname.slice('/docs/'.length))
    return
  }
  send(res, 404, 'text/plain; charset=utf-8', 'Not found')
}

const server = createServer((req, res) => {
  handle(req, res).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error)
    console.error('[docs]', message)
    send(res, 500, 'text/plain; charset=utf-8', `Could not serve the docs: ${message}`)
  })
})

server.listen(DOCS_PORT, () => {
  console.log(`API docs:  http://localhost:${DOCS_PORT}/docs`)
  console.log(`Spec:      http://localhost:${DOCS_PORT}/openapi.json  (YAML: /openapi.yaml)`)
  console.log(`Try it out sends requests to ${API_BASE_URL}. Start the API first: npm run api:start`)
})
