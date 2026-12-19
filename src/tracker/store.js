import { supabase } from '../lib/supabase'

const COLS = 'id,business_name,contact,pitch_slug,status,deal_value,notes,sent_at,reminded_day4_at,reminded_day10_at,created_at'
const fail = (msg) => { throw new Error(msg) }

export async function listProspects() {
  const { data, error } = await supabase.from('prospects').select(COLS).order('created_at', { ascending: false })
  if (error) fail('Could not load your prospects. Please try again.')
  return data
}

export async function addProspect(row) {
  const { data, error } = await supabase.from('prospects').insert(row).select(COLS).single()
  if (error) fail('Could not add that prospect. Check the fields and try again.')
  return data
}

export async function updateProspect(id, patch) {
  const { data, error } = await supabase.from('prospects').update(patch).eq('id', id).select(COLS).single()
  if (error) fail('Could not save that change. Please try again.')
  return data
}

export async function deleteProspect(id) {
  const { error } = await supabase.from('prospects').delete().eq('id', id)
  if (error) fail('Could not delete that prospect. Please try again.')
}

export async function listMyPitches() {
  const { data, error } = await supabase.rpc('my_pitches')
  if (error) fail('Could not load your pitches.')
  return data
}
