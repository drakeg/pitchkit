// The starter's client is the only one, so there is one session. vite.config.js points it
// at src/lib/config.js, which also knows the address of a self-hosted install.
export { sb as supabase } from '../starter/client'
