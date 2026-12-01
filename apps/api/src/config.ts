import dotenv from 'dotenv'
import { z } from 'zod'

dotenv.config()

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3100),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  JWT_SECRET: z.string().min(16),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('7d'),
  TAX_RATE: z.coerce.number().min(0).max(1).default(0.1),
  SHIPPING_FLAT_RATE_CENTS: z.coerce.number().int().nonnegative().default(599),
  PAYMENT_FAILURE_RATE: z.coerce.number().min(0).max(1).default(0),
  PAYMENT_LATENCY_MS: z.coerce.number().int().nonnegative().default(50),
  SHIPPING_FAILURE_RATE: z.coerce.number().min(0).max(1).default(0),
  SHIPPING_LATENCY_MS: z.coerce.number().int().nonnegative().default(20),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
})

const raw = { JWT_SECRET: 'dev-secret-not-for-production', ...process.env }
const result = envSchema.safeParse(raw)
if (!result.success) { console.error('Invalid config:', result.error.flatten().fieldErrors); process.exit(1) }
export const config = result.data
