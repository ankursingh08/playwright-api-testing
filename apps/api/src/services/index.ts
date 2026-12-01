import { compare, hash } from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { v4 as uuidv4 } from 'uuid'
import { config } from '../config'
import { store } from '../db/store'
import { paymentGateway, shippingProvider } from '../external/index'
import { ConflictError, InsufficientStockError, NotFoundError, UnauthorizedError, ValidationError } from '../errors'
import type { AuthTokens, Cart, JwtPayload, Order, OrderItem, OrderStatus, PaginatedResult, Product, Role, User } from '../types'

// ─── Auth ─────────────────────────────────────────────────────────────────────

function signToken(user: User, type: 'access' | 'refresh'): string {
  const payload: JwtPayload = { sub: user.id, email: user.email, role: user.role, type }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return jwt.sign(payload, config.JWT_SECRET, { expiresIn: (type === 'access' ? config.JWT_ACCESS_TTL : config.JWT_REFRESH_TTL) as any })
}

function buildTokens(user: User): AuthTokens {
  const accessToken = signToken(user, 'access')
  const refreshToken = signToken(user, 'refresh')
  store.refreshTokens.add(refreshToken)
  return { accessToken, refreshToken, user: { id: user.id, email: user.email, role: user.role } }
}

export const authService = {
  async register(email: string, password: string, role: Role = 'customer'): Promise<AuthTokens> {
    if ([...store.users.values()].find(u => u.email === email)) throw new ConflictError('Email is already registered')
    const user: User = { id: `user-${uuidv4()}`, email, passwordHash: await hash(password, 10), role, createdAt: new Date().toISOString() }
    store.users.set(user.id, user)
    return buildTokens(user)
  },

  async login(email: string, password: string): Promise<AuthTokens> {
    const user = [...store.users.values()].find(u => u.email === email)
    const dummy = '$2a$04$dummyhashtopreventtimingattacks000000000000000000'
    const valid = await compare(password, user?.passwordHash ?? dummy)
    if (!user || !valid) throw new UnauthorizedError('Invalid email or password')
    return buildTokens(user)
  },

  async refresh(refreshToken: string): Promise<Pick<AuthTokens, 'accessToken'>> {
    if (!store.refreshTokens.has(refreshToken)) throw new UnauthorizedError('Refresh token not recognised')
    let payload: JwtPayload
    try { payload = jwt.verify(refreshToken, config.JWT_SECRET) as JwtPayload }
    catch { store.refreshTokens.delete(refreshToken); throw new UnauthorizedError('Refresh token invalid or expired') }
    if (payload.type !== 'refresh') throw new UnauthorizedError('Invalid token type')
    const user = store.users.get(payload.sub)
    if (!user) throw new UnauthorizedError('User no longer exists')
    return { accessToken: signToken(user, 'access') }
  },

  async logout(refreshToken: string): Promise<void> { store.refreshTokens.delete(refreshToken) },
}

// ─── Products ─────────────────────────────────────────────────────────────────

type SortField = 'price' | 'name' | 'createdAt'
type SortOrder = 'asc' | 'desc'

export const productService = {
  list(page: number, limit: number, filters: { category?: string; minPrice?: number; maxPrice?: number }, sort: SortField = 'createdAt', order: SortOrder = 'desc'): PaginatedResult<Product> {
    let products = [...store.products.values()]
    if (filters.category) products = products.filter(p => p.category === filters.category)
    if (filters.minPrice !== undefined) products = products.filter(p => p.price >= filters.minPrice!)
    if (filters.maxPrice !== undefined) products = products.filter(p => p.price <= filters.maxPrice!)
    products.sort((a, b) => {
      const cmp = sort === 'price' ? a.price - b.price : sort === 'name' ? a.name.localeCompare(b.name) : a.createdAt.localeCompare(b.createdAt)
      return order === 'asc' ? cmp : -cmp
    })
    const total = products.length
    return { items: products.slice((page - 1) * limit, page * limit), page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) }
  },

  getById(id: string): Product {
    const p = store.products.get(id)
    if (!p) throw new NotFoundError(`Product '${id}' not found`)
    return p
  },

  create(data: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>): Product {
    const now = new Date().toISOString()
    const p: Product = { id: `prod-${uuidv4()}`, ...data, createdAt: now, updatedAt: now }
    store.products.set(p.id, p); return p
  },

  update(id: string, data: Partial<Omit<Product, 'id' | 'createdAt' | 'updatedAt'>>): Product {
    const p = store.products.get(id)
    if (!p) throw new NotFoundError(`Product '${id}' not found`)
    const updated = { ...p, ...data, updatedAt: new Date().toISOString() }
    store.products.set(id, updated); return updated
  },

  delete(id: string): void {
    if (!store.products.has(id)) throw new NotFoundError(`Product '${id}' not found`)
    store.products.delete(id)
  },

  etag: (p: Product) => `"${p.id}-${p.updatedAt}"`,
  listEtag: (r: PaginatedResult<Product>) => `"list-${r.total}-${r.items[0]?.updatedAt ?? '0'}"`,
}

// ─── Cart ─────────────────────────────────────────────────────────────────────

export const cartService = {
  get(userId: string): Cart {
    return store.carts.get(userId) ?? { userId, items: [], updatedAt: new Date().toISOString() }
  },

  addItem(userId: string, productId: string, quantity: number): Cart {
    const product = store.products.get(productId)
    if (!product) throw new NotFoundError(`Product '${productId}' not found`)
    const cart = store.carts.get(userId) ?? { userId, items: [], updatedAt: new Date().toISOString() }
    const existing = cart.items.find(i => i.productId === productId)
    if (existing) {
      const newQty = existing.quantity + quantity
      if (product.stock < newQty) throw new ValidationError(`Only ${product.stock} units available`)
      existing.quantity = newQty
    } else {
      if (product.stock < quantity) throw new ValidationError(`Only ${product.stock} units available`)
      cart.items.push({ productId, quantity })
    }
    cart.updatedAt = new Date().toISOString(); store.carts.set(userId, cart); return cart
  },

  updateItem(userId: string, productId: string, quantity: number): Cart {
    const product = store.products.get(productId)
    if (!product) throw new NotFoundError(`Product '${productId}' not found`)
    const cart = store.carts.get(userId)
    if (!cart) throw new NotFoundError('Cart is empty')
    const item = cart.items.find(i => i.productId === productId)
    if (!item) throw new NotFoundError(`Product '${productId}' not in cart`)
    if (product.stock < quantity) throw new ValidationError(`Only ${product.stock} units available`)
    item.quantity = quantity; cart.updatedAt = new Date().toISOString(); store.carts.set(userId, cart); return cart
  },

  removeItem(userId: string, productId: string): Cart {
    const cart = store.carts.get(userId)
    if (!cart) throw new NotFoundError('Cart is empty')
    const idx = cart.items.findIndex(i => i.productId === productId)
    if (idx === -1) throw new NotFoundError(`Product '${productId}' not in cart`)
    cart.items.splice(idx, 1); cart.updatedAt = new Date().toISOString(); store.carts.set(userId, cart); return cart
  },
}

// ─── Orders ───────────────────────────────────────────────────────────────────

const ALLOWED: Record<OrderStatus, OrderStatus[]> = { paid: ['shipped', 'cancelled'], shipped: ['delivered'], delivered: [], cancelled: [] }

function paginate<T>(items: T[], page: number, limit: number): PaginatedResult<T> {
  return { items: items.slice((page - 1) * limit, page * limit), page, limit, total: items.length, totalPages: Math.max(1, Math.ceil(items.length / limit)) }
}

export const orderService = {
  async checkout(userId: string, idempotencyKey: string | undefined, discountCode?: string): Promise<{ order: Order; replayed: boolean }> {
    if (idempotencyKey) {
      const existing = store.idempotencyKeys.get(`${userId}:${idempotencyKey}`)
      if (existing) return { order: existing, replayed: true }
    }
    const cart = store.carts.get(userId)
    if (!cart || cart.items.length === 0) throw new ValidationError('Cart is empty')
    const orderItems: OrderItem[] = []; let subtotal = 0
    for (const ci of cart.items) {
      const p = store.products.get(ci.productId)
      if (!p) throw new NotFoundError(`Product '${ci.productId}' not found`)
      if (p.stock < ci.quantity) throw new InsufficientStockError(p.name, p.stock, ci.quantity)
      orderItems.push({ productId: p.id, name: p.name, price: p.price, quantity: ci.quantity }); subtotal += p.price * ci.quantity
    }
    let discount = 0; let appliedCode: string | undefined
    if (discountCode) {
      const dc = store.discountCodes.get(discountCode.toUpperCase())
      if (!dc) throw new ValidationError(`Discount code '${discountCode}' not found`)
      if (dc.usedCount >= dc.maxUses) throw new ValidationError(`Discount code '${discountCode.toUpperCase()}' has reached its usage limit`)
      discount = Math.round(subtotal * dc.percentage / 100); dc.usedCount++; appliedCode = discountCode.toUpperCase()
    }
    const shipping = await shippingProvider.getRate(orderItems.length)
    const tax = Math.round((subtotal - discount) * config.TAX_RATE)
    const total = subtotal - discount + tax + shipping.amountCents
    const payment = await paymentGateway.charge(total)
    for (const ci of cart.items) { const p = store.products.get(ci.productId)!; p.stock -= ci.quantity; p.updatedAt = new Date().toISOString() }
    const now = new Date().toISOString()
    const order: Order = { id: `ord-${uuidv4()}`, userId, items: orderItems, subtotal, discount, tax, shippingRate: shipping.amountCents, total, discountCode: appliedCode, status: 'paid', paymentId: payment.paymentId, createdAt: now, updatedAt: now }
    store.orders.set(order.id, order); store.carts.delete(userId)
    if (idempotencyKey) store.idempotencyKeys.set(`${userId}:${idempotencyKey}`, order)
    return { order, replayed: false }
  },

  listForUser: (userId: string, page: number, limit: number) => paginate([...store.orders.values()].filter(o => o.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), page, limit),
  listAll: (page: number, limit: number) => paginate([...store.orders.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), page, limit),

  getById(orderId: string, userId: string, role: Role): Order {
    const o = store.orders.get(orderId)
    if (!o || (role === 'customer' && o.userId !== userId)) throw new NotFoundError(`Order '${orderId}' not found`)
    return o
  },

  cancel(orderId: string, userId: string, role: Role): Order {
    const o = store.orders.get(orderId)
    if (!o || (role === 'customer' && o.userId !== userId)) throw new NotFoundError(`Order '${orderId}' not found`)
    if (!ALLOWED[o.status].includes('cancelled')) throw new ValidationError(`Cannot cancel order in '${o.status}' status`, { currentStatus: o.status, allowedTransitions: ALLOWED[o.status] })
    o.status = 'cancelled'; o.updatedAt = new Date().toISOString(); return o
  },

  updateStatus(orderId: string, target: 'shipped' | 'delivered'): Order {
    const o = store.orders.get(orderId)
    if (!o) throw new NotFoundError(`Order '${orderId}' not found`)
    if (!ALLOWED[o.status].includes(target)) throw new ValidationError(`Cannot transition from '${o.status}' to '${target}'`, { currentStatus: o.status, targetStatus: target, allowedTransitions: ALLOWED[o.status] })
    o.status = target; o.updatedAt = new Date().toISOString(); return o
  },
}
