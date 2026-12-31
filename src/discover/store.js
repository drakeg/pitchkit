import { call } from '../lib/api'

export async function findBusinesses(near, miles) {
  const { data, error } = await call('POST', 'discover', { near, miles })
  if (error) throw new Error(error.status === 503 && error.code === 'unavailable' ? 'Business search is not available right now. You can still type the business in yourself.' : error.message)
  return data
}
