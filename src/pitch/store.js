import { supabase } from '../lib/supabase'

// Pitches are written and read only through RPCs; the table itself is closed to the browser.
const SAVE_ERRORS = {
  P0401: 'Create a free account to save this pitch.',
  P0402: "You've used your free pitch. Upgrade to Athlete Pro for unlimited pitches.",
  P0429: 'Too many pitches saved in the last hour. Please try again later.',
}

export async function savePitch(profile, business, pitch) {
  if (!supabase) throw new Error('Saving is not configured (missing Supabase env).')
  const { data, error } = await supabase.rpc('create_pitch', { p_profile: profile, p_business: business, p_pitch: pitch })
  if (error) throw Object.assign(new Error(SAVE_ERRORS[error.code] ?? 'Could not save your pitch. Please try again.'), { code: error.code })
  return data
}

export async function loadPitch(slug) {
  if (!supabase) throw new Error('Not configured.')
  const { data, error } = await supabase.rpc('get_pitch', { p_slug: slug })
  if (error) throw new Error('Could not load this pitch. Please try again.')
  return data
}
