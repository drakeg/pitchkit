import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

if (!url || !key) console.error('PitchKit: VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY are not set; signups are disabled. See .env.example.')

// Public credentials: row-level security limits anonymous users to inserts and
// signed-in users to their own rows. Sessions persist so athletes stay signed in.
export const supabase = url && key ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } }) : null
