import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { config } from '../starter.config'
import { sb } from './client'

const defaults = { app_name: config.name, logo_url: null, accent: null, support_email: null, removal_days: config.removalDays, signups_enabled: true }
const SettingsCtx = createContext({ settings: defaults, reload: () => {} })

// Branding from the database over the defaults in starter.config.js. If the
// request fails, the defaults stay.
export function SettingsProvider({ children }) {
  const [saved, setSaved] = useState(null)
  const reload = useCallback(async () => {
    if (!sb) return
    const { data } = await sb.from('app_settings').select('*').maybeSingle()
    if (data) setSaved(data)
  }, [])
  useEffect(() => { reload() }, [reload])
  const settings = { ...defaults, ...Object.fromEntries(Object.entries(saved || {}).filter(([, v]) => v !== null)) }
  useEffect(() => {
    if (settings.accent) document.documentElement.style.setProperty('--st-accent', settings.accent)
    else document.documentElement.style.removeProperty('--st-accent')
  }, [settings.accent])
  return <SettingsCtx.Provider value={{ settings, reload }}>{children}</SettingsCtx.Provider>
}

export const useSettings = () => useContext(SettingsCtx)
