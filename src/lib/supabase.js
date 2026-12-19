import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

if (!url || !key) console.error('PitchKit: VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY are not set; signups are disabled. See .env.example.')

// Public, insert-only credentials (row-level security blocks all reads).
export const supabase = url && key ? createClient(url, key, { auth: { persistSession: false } }) : null
