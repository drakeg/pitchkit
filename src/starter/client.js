// Supabase client with the publishable (browser-safe) key. Every table has RLS;
// see supabase/migrations. Never put a service-role key in this repo.
import { createClient } from '@supabase/supabase-js'

const URL = import.meta.env.VITE_SUPABASE_URL
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

// Without env vars the public pages still render and the auth pages say what's missing.
export const configured = Boolean(URL && KEY)
export const sb = configured
  ? createClient(URL, KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  : null

// Insert as anon even when someone is signed in: those tables only grant INSERT to anon.
export async function anonInsert(table, row, opts = {}) {
  if (!configured) throw new Error('Supabase is not configured')
  const res = await fetch(`${URL}/rest/v1/${table}`, {
    method: 'POST',
    headers: { apikey: KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify(row),
    ...opts,
  })
  if (!res.ok) throw new Error(`${table} insert failed: ${res.status}`)
}

export const saveRemovalRequest = (email) => anonInsert('removal_requests', { email })

// supabase-js returns { data, error }; throw so callers can use try/catch.
export async function q(promise) {
  const { data, error } = await promise
  if (error) throw error
  return data
}
