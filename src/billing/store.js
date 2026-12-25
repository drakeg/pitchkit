import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

export async function getPlan() {
  const { data, error } = await supabase.rpc('my_plan')
  if (error) throw new Error('Could not load your plan. Please try again.')
  return data
}

// One request per page and user, shared by the nav and the page body.
let cache = {}
function cachedPlan(userId) {
  if (cache.userId !== userId || !cache.promise) {
    cache = { userId, promise: getPlan() }
    cache.promise.catch(() => { cache = {} })
  }
  return cache.promise
}

// undefined = loading, null = unavailable
export function usePlan(session) {
  const [plan, setPlan] = useState(supabase ? undefined : null)
  const userId = session === undefined ? undefined : session?.user.id ?? null
  useEffect(() => {
    if (!supabase || userId === undefined) return
    let live = true
    cachedPlan(userId).then((p) => live && setPlan(p)).catch(() => live && setPlan(null))
    return () => { live = false }
  }, [userId])
  const refresh = useCallback(async () => {
    cache = {}
    const p = await getPlan()
    setPlan(p)
    return p
  }, [])
  return [plan, refresh]
}

async function billing(body) {
  const { data, error } = await supabase.functions.invoke('billing', { body })
  if (error) {
    let msg
    try { msg = (await error.context.json()).error } catch { /* network error or non-JSON */ }
    throw new Error(msg || 'Could not reach billing. Please try again.')
  }
  return data
}

// Asks the billing function for a Stripe-hosted page and goes there.
export async function goToBilling(body) {
  window.location.href = (await billing(body)).url
}

// What this site charges, straight from Stripe. null = unknown: Stripe's page shows the price.
export const getPrices = () => billing({ action: 'prices' }).catch(() => null)

// Administrator: 'settings' reads, 'enable' and 'disable' change. All answer with the settings.
export const billingSettings = (action) => billing({ action })
