import { supabase } from '../lib/supabase'

// Pitches are written and read only through RPCs; the table itself is closed to the browser.
export async function savePitch(profile, business, pitch) {
  if (!supabase) throw new Error('Saving is not configured (missing Supabase env).')
  const { data, error } = await supabase.rpc('create_pitch', { p_profile: profile, p_business: business, p_pitch: pitch })
  if (error) throw new Error('Could not save your pitch. Please try again.')
  return data
}

export async function loadPitch(slug) {
  if (!supabase) throw new Error('Not configured.')
  const { data, error } = await supabase.rpc('get_pitch', { p_slug: slug })
  if (error) throw new Error('Could not load this pitch. Please try again.')
  return data
}
