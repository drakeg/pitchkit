import { supabase } from '../lib/supabase'

export async function findBusinesses(near, miles) {
  const { data, error } = await supabase.functions.invoke('discover', { body: { near, miles } })
  if (error) {
    let msg
    try { msg = (await error.context.json()).error } catch { /* network error or non-JSON */ }
    throw new Error(msg || 'Business search is not available right now. You can still type the business in yourself.')
  }
  return data
}
