export type Role = 'customer' | 'admin'
export type OrderStatus = 'paid' | 'shipped' | 'delivered' | 'cancelled'

export interface User { id: string; email: string; passwordHash: string; role: Role; createdAt: string }
export interface Product { id: string; name: string; description: string; price: number; category: string; stock: number; createdAt: string; updatedAt: string }
export interface CartItem { productId: string; quantity: number }
export interface Cart { userId: string; items: CartItem[]; updatedAt: string }
export interface OrderItem { productId: string; name: string; price: number; quantity: number }
export interface Order { id: string; userId: string; items: OrderItem[]; subtotal: number; discount: number; tax: number; shippingRate: number; total: number; discountCode?: string; status: OrderStatus; paymentId: string; createdAt: string; updatedAt: string }
export interface DiscountCode { code: string; percentage: number; maxUses: number; usedCount: number }
export interface JwtPayload { sub: string; email: string; role: Role; type: 'access' | 'refresh'; iat?: number; exp?: number }
export interface AuthTokens { accessToken: string; refreshToken: string; user: { id: string; email: string; role: Role } }
export interface PaginatedResult<T> { items: T[]; page: number; limit: number; total: number; totalPages: number }
