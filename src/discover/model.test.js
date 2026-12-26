import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RADII, categoryOf } from '../../supabase/functions/_shared/discover.js'
import { TEMPLATES } from '../pitch/templates.js'
import { DISTANCES, countByCategory, filterBusinesses, toPitchBusiness, toProspect } from './model.js'

const list = [
  { id: 'node/1', name: 'Slice House', category: 'pizza', chain: false, town: 'Adrian', phone: '+1 517 555 0100', website: 'https://slice.test/' },
  { id: 'node/2', name: 'Big Chain Pizza', category: 'pizza', chain: true, town: null, phone: null, website: null },
  { id: 'way/3', name: 'Iron Gym', category: 'gym', chain: false, town: null, phone: null, website: null },
]

test('chains are hidden unless asked for, and categories filter', () => {
  assert.deepEqual(filterBusinesses(list).map((b) => b.id), ['node/1', 'way/3'])
  assert.deepEqual(filterBusinesses(list, { category: 'pizza', chains: true }).map((b) => b.id), ['node/1', 'node/2'])
  assert.deepEqual(countByCategory(list, false), { pizza: 1, gym: 1 })
})

test('a result fills the pitch form and the tracker', () => {
  assert.deepEqual(toPitchBusiness(list[0], 'Adrian MI'), { name: 'Slice House', category: 'pizza', location: 'Adrian', contact: '' })
  assert.equal(toPitchBusiness(list[2], 'Adrian MI').location, 'Adrian MI')
  assert.deepEqual(toProspect(list[0]), { business_name: 'Slice House', contact: '+1 517 555 0100 · https://slice.test/', status: 'drafted' })
  assert.equal(toProspect(list[1]).contact, null)
})

test('page, server and pitch templates agree on distances and categories', () => {
  assert.deepEqual(DISTANCES, RADII)
  const tags = [{ amenity: 'restaurant', cuisine: 'pizza' }, { amenity: 'pub' }, { amenity: 'cafe' }, { leisure: 'fitness_centre' }, { amenity: 'car_wash' }, { shop: 'tyres' },
    { shop: 'hairdresser' }, { amenity: 'dentist' }, { healthcare: 'physiotherapist' }, { shop: 'sports' }, { office: 'insurance' }, { tourism: 'motel' }, { craft: 'plumber' }, { shop: 'florist' }]
  assert.deepEqual(tags.map(categoryOf).sort(), Object.keys(TEMPLATES).sort())
})
