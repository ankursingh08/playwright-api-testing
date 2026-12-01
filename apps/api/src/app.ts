import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import { config } from './config'
import { errorHandler } from './middleware/index'
import { authRouter, cartRouter, ordersRouter, productsRouter, testRouter } from './routes/index'

export function createApp(): express.Application {
  const app = express()
  app.use(helmet())
  app.use(cors({ origin: '*', exposedHeaders: ['ETag', 'Idempotent-Replayed', 'RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset', 'Retry-After'] }))
  app.use(express.json())

  const globalLimiter = rateLimit({ windowMs: config.RATE_LIMIT_WINDOW_MS, max: config.RATE_LIMIT_MAX, standardHeaders: true, legacyHeaders: false, message: { error: 'RATE_LIMIT_EXCEEDED', message: 'Too many requests' } })
  const authLimiter = rateLimit({ windowMs: config.RATE_LIMIT_WINDOW_MS, max: config.AUTH_RATE_LIMIT_MAX, standardHeaders: true, legacyHeaders: false, message: { error: 'RATE_LIMIT_EXCEEDED', message: 'Too many authentication attempts' } })

  app.use(globalLimiter)
  app.get('/health', (_req, res) => { res.json({ status: 'ok', timestamp: new Date().toISOString(), env: config.NODE_ENV }) })
  app.use('/auth', authLimiter, authRouter)
  app.use('/products', productsRouter)
  app.use('/cart', cartRouter)
  app.use('/orders', ordersRouter)
  if (config.NODE_ENV !== 'production') app.use('/test', testRouter)
  app.use((_req, res) => { res.status(404).json({ error: 'NOT_FOUND', message: 'Route not found' }) })
  app.use(errorHandler)
  return app
}
