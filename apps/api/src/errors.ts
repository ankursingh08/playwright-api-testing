export class AppError extends Error {
  constructor(public readonly statusCode: number, public readonly errorCode: string, message: string, public readonly details?: unknown) {
    super(message); this.name = this.constructor.name; Error.captureStackTrace(this, this.constructor)
  }
}
export class UnauthorizedError extends AppError { constructor(m = 'Authentication required') { super(401, 'UNAUTHORIZED', m) } }
export class PaymentError extends AppError { constructor(m = 'Payment processing failed') { super(402, 'PAYMENT_FAILED', m) } }
export class ForbiddenError extends AppError { constructor(m = 'Insufficient permissions') { super(403, 'FORBIDDEN', m) } }
export class NotFoundError extends AppError { constructor(m = 'Resource not found') { super(404, 'NOT_FOUND', m) } }
export class ConflictError extends AppError { constructor(m: string, d?: unknown) { super(409, 'CONFLICT', m, d) } }
export class ValidationError extends AppError { constructor(m: string, d?: unknown) { super(422, 'VALIDATION_ERROR', m, d) } }
export class InsufficientStockError extends AppError {
  constructor(productName: string, available: number, requested: number) {
    super(422, 'INSUFFICIENT_STOCK', `Insufficient stock for "${productName}"`, { productName, available, requested })
  }
}
