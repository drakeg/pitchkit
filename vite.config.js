import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const env = process.env

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  define: { __PITCHKIT_BUILD__: JSON.stringify({ email: Boolean(env.SMTP_HOST && env.SMTP_FROM), discovery: env.DISCOVERY !== 'off' }) },
  // `npm run dev` with `npm run api` in another terminal
  server: { proxy: { '/api': 'http://localhost:8000', '/brand/logo': { target: 'http://localhost:8000', rewrite: () => '/api/logo' } } },
})
