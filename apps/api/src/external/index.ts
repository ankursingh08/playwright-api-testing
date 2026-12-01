import { v4 as uuidv4 } from 'uuid'
import { config } from '../config'
import { PaymentError } from '../errors'

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

export const paymentGateway = {
  async charge(amountCents: number): Promise<{ paymentId: string; status: 'succeeded'; amountCharged: number }> {
    await sleep(config.PAYMENT_LATENCY_MS)
    if (Math.random() < config.PAYMENT_FAILURE_RATE) throw new PaymentError('Card declined (simulated)')
    return { paymentId: `pay_${uuidv4().replace(/-/g, '').slice(0, 24)}`, status: 'succeeded', amountCharged: amountCents }
  },
}

export const shippingProvider = {
  async getRate(itemCount: number): Promise<{ rateId: string; carrier: 'STANDARD_POST'; amountCents: number; estimatedDays: number }> {
    await sleep(config.SHIPPING_LATENCY_MS)
    if (Math.random() < config.SHIPPING_FAILURE_RATE) throw new Error('Shipping provider unavailable (simulated)')
    return { rateId: `ship_${Date.now()}`, carrier: 'STANDARD_POST', amountCents: config.SHIPPING_FLAT_RATE_CENTS, estimatedDays: itemCount > 5 ? 5 : 3 }
  },
}
