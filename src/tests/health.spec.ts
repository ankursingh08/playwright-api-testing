import { test, expect } from '@playwright/test'

/**
 * Layer 1 — Raw `request` fixture.
 *
 * No helpers, no page objects, no service abstractions.
 * Every assertion is explicit. Feel the friction — it will motivate
 * every abstraction we introduce in later layers.
 *
 * Notice: no beforeEach reset here yet. We're on the happy path.
 * Test isolation becomes the topic of Layer 8.
 */

// ─── Health ───────────────────────────────────────────────────────────────────

test.describe('GET /health', () => {
  test('returns 200 with expected shape', async ({ request }) => {
    const response = await request.get('/health')

    // Assert the exact status code — not just response.ok().
    // A future API change from 200 to 204 would break this intentionally.
    expect(response.status()).toBe(200)

    // Header assertions — verify the API is communicating the right contract.
    // Playwright normalises header names to lowercase.
    expect(response.headers()['content-type']).toContain('application/json')

    const body = await response.json()

    // Use toMatchObject — allows extra fields, pins what we care about.
    expect(body).toMatchObject({
      status: 'ok',
      env: 'test',
    })

    // Type assertions on individual fields — not just "it's there" but "it's the right type".
    expect(typeof body.timestamp).toBe('string')
    expect(new Date(body.timestamp).getTime()).not.toBeNaN()
  })
})

// ─── Products — list ─────────────────────────────────────────────────────────

test.describe('GET /products', () => {
  test('returns paginated product list with correct defaults', async ({ request }) => {
    const response = await request.get('/products')

    expect(response.status()).toBe(200)

    const body = await response.json()

    // Assert the pagination envelope shape — this is a contract assertion.
    // If a developer removes `totalPages` from the response, this breaks.
    expect(body).toMatchObject({
      page:       1,
      limit:      10,
      total:      20,   // all 20 seed products
      totalPages: 2,
    })

    // Assert the items array — length should match the limit.
    expect(body.items).toHaveLength(10)
  })

  test('respects page and limit query params', async ({ request }) => {
    const response = await request.get('/products?page=2&limit=5')

    expect(response.status()).toBe(200)

    const body = await response.json()
    expect(body.page).toBe(2)
    expect(body.limit).toBe(5)
    expect(body.total).toBe(20)
    expect(body.totalPages).toBe(4)
    expect(body.items).toHaveLength(5)
  })

  test('last page returns fewer items than limit', async ({ request }) => {
    // 20 products, limit=6 → 4 pages, last page has 2 items
    const response = await request.get('/products?page=4&limit=6')

    expect(response.status()).toBe(200)

    const body = await response.json()
    expect(body.items).toHaveLength(2)
    expect(body.totalPages).toBe(4)
  })

  test('filters by category', async ({ request }) => {
    const response = await request.get('/products?category=books')

    expect(response.status()).toBe(200)

    const body = await response.json()
    expect(body.total).toBe(4)
    // Every item in the result must belong to the requested category.
    for (const item of body.items) {
      expect(item.category).toBe('books')
    }
  })

  test('sorts by price ascending', async ({ request }) => {
    const response = await request.get('/products?sort=price&order=asc&limit=20')

    expect(response.status()).toBe(200)

    const prices: number[] = (await response.json()).items.map((p: { price: number }) => p.price)

    // Assert the sort is correct — compare adjacent elements.
    for (let i = 1; i < prices.length; i++) {
      expect(prices[i]).toBeGreaterThanOrEqual(prices[i - 1])
    }
  })

  test('returns 422 for invalid query parameters', async ({ request }) => {
    const response = await request.get('/products?page=0')  // page must be >= 1

    expect(response.status()).toBe(422)

    const body = await response.json()
    expect(body.error).toBe('VALIDATION_ERROR')
    expect(body.details).toHaveProperty('page')
  })
})

// ─── Products — single resource with ETags ───────────────────────────────────

test.describe('GET /products/:id', () => {
  test('returns product with ETag header', async ({ request }) => {
    const response = await request.get('/products/prod-001')

    expect(response.status()).toBe(200)

    // ETag must be a quoted string — this is RFC 7232 format.
    const etag = response.headers()['etag']
    expect(etag).toBeDefined()
    expect(etag).toMatch(/^"[^"]+?"$/)

    const product = await response.json()
    expect(product.id).toBe('prod-001')
    expect(typeof product.price).toBe('number')   // price is an integer (cents)
    expect(Number.isInteger(product.price)).toBe(true)
  })

  test('returns 304 when If-None-Match matches current ETag', async ({ request }) => {
    // Step 1 — fetch to get the current ETag.
    const first = await request.get('/products/prod-001')
    expect(first.status()).toBe(200)
    const etag = first.headers()['etag']

    // Step 2 — conditional GET with the ETag we just received.
    const second = await request.get('/products/prod-001', {
      headers: { 'if-none-match': etag },
    })

    // 304 = Not Modified. No body is returned. This is the caching contract.
    expect(second.status()).toBe(304)
  })

  test('returns 200 when If-None-Match is stale', async ({ request }) => {
    const response = await request.get('/products/prod-001', {
      headers: { 'if-none-match': '"stale-etag-value"' },
    })

    expect(response.status()).toBe(200)
  })

  test('returns 404 for unknown product id', async ({ request }) => {
    const response = await request.get('/products/prod-does-not-exist')

    expect(response.status()).toBe(404)

    const body = await response.json()
    expect(body.error).toBe('NOT_FOUND')
    expect(typeof body.message).toBe('string')
  })
})
