import { call, rpc } from '../lib/api'

const fail = (msg) => { throw new Error(msg) }

export async function listProspects() {
  const { data, error } = await call('GET', 'prospects')
  if (error) fail('Could not load your prospects. Please try again.')
  return data
}

export async function addProspect(row) {
  const { data, error } = await call('POST', 'prospects', row)
  if (error) fail('Could not add that prospect. Check the fields and try again.')
  return data
}

export async function updateProspect(id, patch) {
  const { data, error } = await call('PATCH', `prospects/${id}`, patch)
  if (error) fail('Could not save that change. Please try again.')
  return data
}

export async function deleteProspect(id) {
  const { error } = await call('DELETE', `prospects/${id}`)
  if (error) fail('Could not delete that prospect. Please try again.')
}

export async function listMyPitches() {
  const { data, error } = await rpc('my_pitches')
  if (error) fail('Could not load your pitches.')
  return data
}
