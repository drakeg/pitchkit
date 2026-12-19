import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

// undefined = still loading, null = signed out, object = session
export function useSession() {
  const [session, setSession] = useState(supabase ? undefined : null)
  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session ?? null))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s ?? null))
    return () => data.subscription.unsubscribe()
  }, [])
  return session
}

export function signOut() { return supabase?.auth.signOut() }

export function nextPath(fallback = '/tracker') {
  const n = new URLSearchParams(window.location.search).get('next') || ''
  return /^\/(?![/\\])/.test(n) && !n.includes('\\') ? n : fallback
}
