import type { NextFunction, Request, Response } from 'express'
import type { ZodSchema } from 'zod'
import jwt from 'jsonwebtoken'
import { config } from '../config'
import { ForbiddenError, UnauthorizedError } from '../errors'
import type { JwtPayload, Role } from '../types'
import { AppError } from '../errors'

// ─── validate ────────────────────────────────────────────────────────────────
export function validate(schema: ZodSchema) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body)
    if (!result.success) {
      res.status(422).json({ error: 'VALIDATION_ERROR', message: 'Request validation failed', details: result.error.flatten().fieldErrors })
      return
    }
    req.body = result.data
    next()
  }
}

// ─── auth ─────────────────────────────────────────────────────────────────────
declare global { namespace Express { interface Request { user?: JwtPayload } } }

export function authenticate(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization
  if (!authHeader?.startsWith('Bearer ')) { next(new UnauthorizedError('Bearer token required')); return }
  const token = authHeader.slice(7)
  try {
    const payload = jwt.verify(token, config.JWT_SECRET) as JwtPayload
    if (payload.type !== 'access') { next(new UnauthorizedError('Access token required')); return }
    req.user = payload; next()
  } catch (err) {
    next(err instanceof jwt.TokenExpiredError ? new UnauthorizedError('Token expired') : new UnauthorizedError('Invalid token'))
  }
}

export function requireRole(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) { next(new UnauthorizedError()); return }
    if (!roles.includes(req.user.role)) { next(new ForbiddenError(`Required role: ${roles.join(' or ')}`)); return }
    next()
  }
}

// ─── errorHandler ─────────────────────────────────────────────────────────────
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({ error: err.errorCode, message: err.message, ...(err.details !== undefined && { details: err.details }) })
    return
  }
  if (err instanceof SyntaxError && 'status' in err && (err as SyntaxError & { status: number }).status === 400) {
    res.status(400).json({ error: 'BAD_REQUEST', message: 'Invalid JSON body' }); return
  }
  console.error('[UNHANDLED ERROR]', err)
  res.status(500).json({ error: 'INTERNAL_SERVER_ERROR', message: 'An unexpected error occurred' })
}
