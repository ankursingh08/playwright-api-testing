import { Router } from 'express'
import { z } from 'zod'
import { authenticate, requireRole, validate } from '../middleware/index'
import { authService, cartService, orderService, productService } from '../services/index'
import { resetStore } from '../db/store'

// ─── Auth ─────────────────────────────────────────────────────────────────────
export const authRouter = Router()

const RegisterSchema = z.object({ email: z.string().email(), password: z.string().min(8), role: z.enum(['customer', 'admin']).default('customer') })
const LoginSchema = z.object({ email: z.string().email(), password: z.string().min(1) })
const RefreshSchema = z.object({ refreshToken: z.string().min(1) })

authRouter.post('/register', validate(RegisterSchema), async (req, res, next) => {
  try { res.status(201).json(await authService.register(req.body.email, req.body.password, req.body.role)) } catch (e) { next(e) }
})
authRouter.post('/login', validate(LoginSchema), async (req, res, next) => {
  try { res.json(await authService.login(req.body.email, req.body.password)) } catch (e) { next(e) }
})
authRouter.post('/refresh', validate(RefreshSchema), async (req, res, next) => {
  try { res.json(await authService.refresh(req.body.refreshToken)) } catch (e) { next(e) }
})
authRouter.post('/logout', validate(RefreshSchema), async (req, res, next) => {
  try { await authService.logout(req.body.refreshToken); res.status(204).send() } catch (e) { next(e) }
})
authRouter.get('/me', authenticate, (req, res) => { res.json({ user: req.user }) })

// ─── Products ─────────────────────────────────────────────────────────────────
export const productsRouter = Router()

const ListQ = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(10), category: z.string().optional(), minPrice: z.coerce.number().int().min(0).optional(), maxPrice: z.coerce.number().int().min(0).optional(), sort: z.enum(['price', 'name', 'createdAt']).default('createdAt'), order: z.enum(['asc', 'desc']).default('desc') })
const CreateProduct = z.object({ name: z.string().min(1).max(200), description: z.string().min(1), price: z.number().int().min(1), category: z.string().min(1), stock: z.number().int().min(0) })

productsRouter.get('/', (req, res, next) => {
  try {
    const p = ListQ.safeParse(req.query)
    if (!p.success) { res.status(422).json({ error: 'VALIDATION_ERROR', message: 'Invalid query', details: p.error.flatten().fieldErrors }); return }
    const result = productService.list(p.data.page, p.data.limit, { category: p.data.category, minPrice: p.data.minPrice, maxPrice: p.data.maxPrice }, p.data.sort, p.data.order)
    const etag = productService.listEtag(result)
    if (req.headers['if-none-match'] === etag) { res.status(304).send(); return }
    res.setHeader('ETag', etag); res.json(result)
  } catch (e) { next(e) }
})
productsRouter.get('/:id', (req, res, next) => {
  try {
    const product = productService.getById(req.params.id)
    const etag = productService.etag(product)
    if (req.headers['if-none-match'] === etag) { res.status(304).send(); return }
    res.setHeader('ETag', etag); res.json(product)
  } catch (e) { next(e) }
})
productsRouter.post('/', authenticate, requireRole('admin'), validate(CreateProduct), (req, res, next) => {
  try { res.status(201).json(productService.create(req.body)) } catch (e) { next(e) }
})
productsRouter.patch('/:id', authenticate, requireRole('admin'), validate(CreateProduct.partial()), (req, res, next) => {
  try { res.json(productService.update(req.params.id, req.body)) } catch (e) { next(e) }
})
productsRouter.delete('/:id', authenticate, requireRole('admin'), (req, res, next) => {
  try { productService.delete(req.params.id); res.status(204).send() } catch (e) { next(e) }
})

// ─── Cart ─────────────────────────────────────────────────────────────────────
export const cartRouter = Router()
cartRouter.use(authenticate)

const AddItem = z.object({ productId: z.string().min(1), quantity: z.number().int().min(1) })
const UpdateItem = z.object({ quantity: z.number().int().min(1) })

cartRouter.get('/', (req, res, next) => { try { res.json(cartService.get(req.user!.sub)) } catch (e) { next(e) } })
cartRouter.post('/items', validate(AddItem), (req, res, next) => { try { res.status(201).json(cartService.addItem(req.user!.sub, req.body.productId, req.body.quantity)) } catch (e) { next(e) } })
cartRouter.patch('/items/:productId', validate(UpdateItem), (req, res, next) => { try { res.json(cartService.updateItem(req.user!.sub, req.params.productId, req.body.quantity)) } catch (e) { next(e) } })
cartRouter.delete('/items/:productId', (req, res, next) => { try { res.json(cartService.removeItem(req.user!.sub, req.params.productId)) } catch (e) { next(e) } })

// ─── Orders ───────────────────────────────────────────────────────────────────
export const ordersRouter = Router()
ordersRouter.use(authenticate)

const CheckoutSchema = z.object({ discountCode: z.string().optional() })
const StatusSchema = z.object({ status: z.enum(['shipped', 'delivered']) })
const PaginQ = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(50).default(10) })

ordersRouter.post('/', validate(CheckoutSchema), async (req, res, next) => {
  try {
    const idem = req.headers['idempotency-key'] as string | undefined
    const { order, replayed } = await orderService.checkout(req.user!.sub, idem, req.body.discountCode)
    if (replayed) { res.setHeader('Idempotent-Replayed', 'true'); res.status(200).json(order) } else { res.status(201).json(order) }
  } catch (e) { next(e) }
})
ordersRouter.get('/', (req, res, next) => {
  try {
    const p = PaginQ.safeParse(req.query)
    if (!p.success) { res.status(422).json({ error: 'VALIDATION_ERROR', message: 'Invalid query', details: p.error.flatten().fieldErrors }); return }
    const result = req.user!.role === 'admin' ? orderService.listAll(p.data.page, p.data.limit) : orderService.listForUser(req.user!.sub, p.data.page, p.data.limit)
    res.json(result)
  } catch (e) { next(e) }
})
ordersRouter.get('/:id', (req, res, next) => { try { res.json(orderService.getById(req.params.id, req.user!.sub, req.user!.role)) } catch (e) { next(e) } })
ordersRouter.post('/:id/cancel', (req, res, next) => { try { res.json(orderService.cancel(req.params.id, req.user!.sub, req.user!.role)) } catch (e) { next(e) } })
ordersRouter.patch('/:id/status', requireRole('admin'), validate(StatusSchema), (req, res, next) => { try { res.json(orderService.updateStatus(req.params.id, req.body.status)) } catch (e) { next(e) } })

// ─── Test ─────────────────────────────────────────────────────────────────────
export const testRouter = Router()
testRouter.post('/reset', (_req, res) => {
  resetStore()
  res.json({ message: 'Store reset to initial seed state', seeded: { admin: 'admin@store.test', products: 20, discountCodes: ['SAVE10', 'SAVE20', 'HALF', 'MAXED'] } })
})
