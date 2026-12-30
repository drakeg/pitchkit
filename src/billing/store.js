import { useCallback, useEffect, useState } from 'react'
import { call, rpc } from '../lib/api'

export async function getPlan() {
  const { data, error } = await rpc('my_plan')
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
  const [plan, setPlan] = useState(undefined)
  const userId = session === undefined ? undefined : session?.user.id ?? null
  useEffect(() => {
    if (userId === undefined) return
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
  const { data, error } = await call('POST', 'billing', body)
  if (error) throw new Error(error.message)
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
