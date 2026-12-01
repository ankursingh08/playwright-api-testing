import { createApp } from './app'
import { config } from './config'

const app = createApp()
const server = app.listen(config.PORT, () => {
  console.log(`E-commerce API running on http://localhost:${config.PORT} [${config.NODE_ENV}]`)
})

const shutdown = (sig: string) => { console.log(`${sig} — shutting down`); server.close(() => process.exit(0)) }
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
export default app
