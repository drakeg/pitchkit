import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { sb } from './client'
import { SettingsProvider } from './settings'

const AuthCtx = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(undefined) // undefined = still loading
  const [loaded, setLoaded] = useState(null) // { uid, profile } once fetched for that user

  const loadProfile = useCallback(async (s) => {
    if (!s) { setLoaded(null); return }
    const { data } = await sb.profile()
    setLoaded({ uid: s.user.id, profile: data ?? null })
  }, [])

  useEffect(() => {
    const show = (s) => { setSession(s); loadProfile(s) }
    sb.getSession().then(show)
    return sb.onSession(show)
  }, [loadProfile])

  const ready = !session || loaded?.uid === session.user.id
  const value = {
    session, user: session?.user ?? null, profile: session && ready ? loaded.profile : null,
    recovery: session?.recovery === true, // opened from a password link
    loading: session === undefined || !ready,
    signOut: async () => { await sb.auth.signOut() },
  }
  return <AuthCtx.Provider value={value}><SettingsProvider>{children}</SettingsProvider></AuthCtx.Provider>
}

export const useAuth = () => useContext(AuthCtx)
