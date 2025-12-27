import { Hono } from 'hono'
import files from './routes/files'
import 'dotenv/config'

const app = new Hono()

app.route('/files', files)

app.get('/', (c) => {
  return c.text('Hono + Bun + Cloudflare R2 API 🚀')
})

export default app
