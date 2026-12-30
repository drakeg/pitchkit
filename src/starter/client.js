// The starter's data access, over our own API (src/lib/api.js). No outside login service.
import { add, auth, call, getSession, onSession, rpc } from '../lib/api'

export const configured = true
export const sb = {
  auth, rpc, getSession, onSession,
  profile: () => call('GET', 'me'),
  settings: () => call('GET', 'settings'),
  removalRequests: () => call('GET', 'removal-requests'),
}

// Calls answer { data, error }; throw so callers can use try/catch.
export async function q(promise) {
  const { data, error } = await promise
  if (error) throw Object.assign(new Error(error.message), { code: error.code })
  return data
}
export const anonInsert = (table, row) => q(add(table, row))
export const saveRemovalRequest = (email) => anonInsert('removal_requests', { email })
