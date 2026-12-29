import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The starter reads its API address at build time. A self-hosted image learns it in the
// browser (/config.js), so take both values from src/lib/config.js instead of editing the
// starter. Fails the build if a newer starter no longer has these lines.
const starterApi = {
  name: 'pitchkit-starter-api',
  enforce: 'pre',
  transform(code, id) {
    if (!id.split('?')[0].endsWith('/src/starter/client.js')) return
    let out = code
    for (const [from, to] of [['import.meta.env.VITE_SUPABASE_URL', 'apiUrl'], ['import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY', 'apiKey']]) {
      if (!out.includes(from)) this.error(`${from} is not in src/starter/client.js; update vite.config.js`)
      out = out.replace(from, to)
    }
    return { code: `import { apiKey, apiUrl } from '../lib/config'\n${out}`, map: null }
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [starterApi, react()],
})
