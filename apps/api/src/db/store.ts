import { hashSync } from 'bcryptjs'
import type { Cart, DiscountCode, Order, Product, User } from '../types'

export interface AppStore {
  users: Map<string, User>; products: Map<string, Product>; carts: Map<string, Cart>
  orders: Map<string, Order>; refreshTokens: Set<string>
  idempotencyKeys: Map<string, Order>; discountCodes: Map<string, DiscountCode>
}

export const store: AppStore = {
  users: new Map(), products: new Map(), carts: new Map(), orders: new Map(),
  refreshTokens: new Set(), idempotencyKeys: new Map(), discountCodes: new Map(),
}

function buildSeedProducts(): Product[] {
  const now = new Date().toISOString()
  return [
    { id: 'prod-001', name: 'Wireless Headphones Pro',     description: 'Premium noise-cancelling headphones, 30h battery',    price: 19999, category: 'electronics', stock: 50,  createdAt: now, updatedAt: now },
    { id: 'prod-002', name: 'Mechanical Keyboard',          description: 'TKL mechanical keyboard with Cherry MX switches',     price: 12999, category: 'electronics', stock: 30,  createdAt: now, updatedAt: now },
    { id: 'prod-003', name: 'Wireless Mouse',               description: 'Ergonomic wireless mouse, 6 programmable buttons',    price:  4999, category: 'electronics', stock: 75,  createdAt: now, updatedAt: now },
    { id: 'prod-004', name: '4K Webcam',                    description: '4K USB-C webcam with built-in ring light',            price:  8999, category: 'electronics', stock: 20,  createdAt: now, updatedAt: now },
    { id: 'prod-005', name: 'USB-C Hub 7-in-1',             description: 'HDMI, SD card reader and 3xUSB-A',                   price:  3999, category: 'electronics', stock: 60,  createdAt: now, updatedAt: now },
    { id: 'prod-006', name: 'Smart Speaker',                description: 'Voice-controlled speaker with room-filling sound',    price:  9999, category: 'electronics', stock: 40,  createdAt: now, updatedAt: now },
    { id: 'prod-007', name: 'Portable SSD 1TB',             description: 'USB 3.2 Gen 2, 1050 MB/s read speed',                price: 11999, category: 'electronics', stock: 35,  createdAt: now, updatedAt: now },
    { id: 'prod-008', name: 'Monitor Light Bar',            description: 'Screenbar with auto-dimming sensor',                  price:  4499, category: 'electronics', stock: 45,  createdAt: now, updatedAt: now },
    { id: 'prod-009', name: 'Classic Oxford Shirt',         description: 'Premium cotton Oxford shirt, slim fit',               price:  4999, category: 'clothing',     stock: 100, createdAt: now, updatedAt: now },
    { id: 'prod-010', name: 'Merino Wool Sweater',          description: 'Lightweight merino crew-neck sweater',                price:  8999, category: 'clothing',     stock: 60,  createdAt: now, updatedAt: now },
    { id: 'prod-011', name: 'Chino Trousers',               description: 'Slim-fit stretch chino trousers',                    price:  5999, category: 'clothing',     stock: 80,  createdAt: now, updatedAt: now },
    { id: 'prod-012', name: 'Winter Parka',                 description: 'Waterproof down parka, rated to -20 C',              price: 24999, category: 'clothing',     stock: 25,  createdAt: now, updatedAt: now },
    { id: 'prod-013', name: 'Running Socks 3-Pack',         description: 'Moisture-wicking cushioned running socks',           price:  1299, category: 'clothing',     stock: 200, createdAt: now, updatedAt: now },
    { id: 'prod-014', name: 'Clean Code',                   description: 'A handbook of agile software craftsmanship',          price:  3499, category: 'books',        stock: 40,  createdAt: now, updatedAt: now },
    { id: 'prod-015', name: 'Designing Data-Intensive Apps',description: 'Reliable, scalable, and maintainable systems',       price:  4999, category: 'books',        stock: 35,  createdAt: now, updatedAt: now },
    { id: 'prod-016', name: 'The Pragmatic Programmer',     description: '20th Anniversary Edition',                           price:  4499, category: 'books',        stock: 30,  createdAt: now, updatedAt: now },
    { id: 'prod-017', name: 'Staff Engineer',               description: 'Leadership beyond the management track',             price:  3299, category: 'books',        stock: 50,  createdAt: now, updatedAt: now },
    { id: 'prod-018', name: 'Desk Organiser',               description: 'Bamboo desktop organiser, 8 compartments',           price:  2999, category: 'home',         stock: 70,  createdAt: now, updatedAt: now },
    { id: 'prod-019', name: 'Ceramic Pour-Over Set',        description: 'Handcrafted ceramic pour-over with carafe',          price:  5999, category: 'home',         stock: 15,  createdAt: now, updatedAt: now },
    { id: 'prod-020', name: 'Limited Edition Print',        description: 'Numbered limited-edition art print, 50x70 cm',      price: 14999, category: 'home',         stock: 2,   createdAt: now, updatedAt: now },
  ]
}

export function resetStore(): void {
  store.users.clear(); store.products.clear(); store.carts.clear(); store.orders.clear()
  store.refreshTokens.clear(); store.idempotencyKeys.clear(); store.discountCodes.clear()
  store.users.set('user-admin', { id: 'user-admin', email: 'admin@store.test', passwordHash: hashSync('Admin1234!', 4), role: 'admin', createdAt: new Date().toISOString() })
  for (const p of buildSeedProducts()) store.products.set(p.id, p)
  for (const dc of [
    { code: 'SAVE10', percentage: 10, maxUses: 1000, usedCount: 0 },
    { code: 'SAVE20', percentage: 20, maxUses: 100,  usedCount: 0 },
    { code: 'HALF',   percentage: 50, maxUses: 10,   usedCount: 0 },
    { code: 'MAXED',  percentage: 15, maxUses: 1,    usedCount: 1 },
  ]) store.discountCodes.set(dc.code, dc)
}

resetStore()
