import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { sb } from './client'
import { SettingsProvider } from './settings'

const AuthCtx = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(sb ? undefined : null) // undefined = still loading
  const [loaded, setLoaded] = useState(null) // { uid, profile } once fetched for that user
  const [recovery, setRecovery] = useState(false)

  const loadProfile = useCallback(async (s) => {
    if (!s) { setLoaded(null); return }
    const { data } = await sb.from('profiles').select('id, email, name, is_admin, is_owner, disabled_at').eq('id', s.user.id).maybeSingle()
    setLoaded({ uid: s.user.id, profile: data ?? null })
  }, [])

  useEffect(() => {
    if (!sb) return
    sb.auth.getSession().then(({ data }) => { setSession(data.session); loadProfile(data.session) })
    const { data: sub } = sb.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      setSession(s)
      // Defer: supabase-js warns against awaiting queries inside this callback.
      setTimeout(() => loadProfile(s), 0)
    })
    return () => sub.subscription.unsubscribe()
  }, [loadProfile])

  const ready = !session || loaded?.uid === session.user.id
  const value = {
    session, user: session?.user ?? null, profile: session && ready ? loaded.profile : null,
    recovery, setRecovery,
    loading: session === undefined || !ready,
    signOut: async () => { await sb?.auth.signOut() },
  }
  return <AuthCtx.Provider value={value}><SettingsProvider>{children}</SettingsProvider></AuthCtx.Provider>
}

export const useAuth = () => useContext(AuthCtx)
