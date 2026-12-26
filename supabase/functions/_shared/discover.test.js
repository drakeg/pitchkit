import { test } from 'node:test'
import assert from 'node:assert/strict'
import { categoryOf, discoveryConfig, handleDiscover, milesBetween, overpassQuery, toBusinesses } from './discover.js'

const user = { id: 'u1' }
const cfg = discoveryConfig((k) => ({ SITE_URL: 'https://pk.test' })[k])
const center = { lat: 41.9, lon: -84.04 }
const el = (id, tags, lat = 41.901) => ({ type: 'node', id, lat, lon: -84.04, tags })
const shop = el(1, { name: 'Slice House', amenity: 'restaurant', cuisine: 'italian;pizza', 'addr:housenumber': '12', 'addr:street': 'Main St', 'addr:city': 'Adrian', phone: '+1 517 555 0100', website: 'slice.test' })

function setup({ begin = { wait_ms: 0 }, place = [{ lat: '41.9', lon: '-84.04', display_name: 'Adrian College, Adrian, Michigan' }], osm = { elements: [shop] }, status = 200, storeError = null } = {}) {
  const calls = []; const fetched = []; const slept = []; const logs = []
  return { calls, fetched, slept, logs, deps: {
    cfg, log: (...a) => logs.push(a.join(' ')), sleep: async (ms) => { slept.push(ms) },
    db: { rpc: async (name, args) => { calls.push([name, args]); return name === 'discovery_begin' ? { data: begin, error: null } : { data: null, error: storeError } } },
    fetch: async (url, init) => { fetched.push([url, init]); return Response.json(url.includes('nominatim') ? place : osm, { status }) },
  } }
}
const go = (s, body = { near: '  Adrian   College ', miles: 3 }) => handleDiscover(body, user, s.deps)

test('a search finds the place, maps businesses to categories and keeps the answer', async () => {
  const s = setup({ begin: { wait_ms: 900 } })
  const r = await go(s)
  assert.equal(r.status, 200)
  assert.deepEqual(r.body.businesses, [{ id: 'node/1', name: 'Slice House', category: 'pizza', miles: 0.1, address: '12 Main St', town: 'Adrian', phone: '+1 517 555 0100', website: 'https://slice.test/', chain: false }])
  assert.deepEqual(s.slept, [900], 'waits for its turn')
  assert.deepEqual(s.calls.map(([n, a]) => [n, a.p_key]), [['discovery_begin', 'v1|3|adrian college'], ['discovery_store', 'v1|3|adrian college']])
  assert.ok(s.fetched.length === 2 && s.fetched.every(([, i]) => i.headers['User-Agent'].includes('https://pk.test')))
})

test('cached, limited, busy and switched-off searches never reach the map servers', async () => {
  for (const [begin, status] of [[{ result: { place: 'x', businesses: [] } }, 200], [{ limited: true }, 429], [{ wait_ms: 60000 }, 503]]) {
    const s = setup({ begin }); assert.equal((await go(s)).status, status); assert.equal(s.fetched.length, 0)
  }
  const off = setup(); off.deps.cfg = discoveryConfig((k) => ({ DISCOVERY: 'off' })[k])
  assert.equal((await go(off)).status, 503); assert.equal(off.calls.length, 0)
})

test('bad input, unknown places and map failures get a clear answer and are not cached', async () => {
  for (const body of [null, { near: 'ab' }, { near: 'x'.repeat(121) }, { near: 'Adrian', miles: 500 }, { near: 'Adrian', miles: 'x' }]) assert.equal((await go(setup(), body)).status, 400)
  for (const [over, status] of [[{ place: [] }, 404], [{ status: 429 }, 502], [{ osm: { elements: [], remark: 'runtime error: Query timed out' } }, 502]]) {
    const s = setup(over); assert.equal((await go(s)).status, status)
    assert.ok(!s.calls.some(([n]) => n === 'discovery_store')); assert.ok(!s.logs.join().includes('Adrian'))
  }
  assert.equal((await go(setup({ storeError: { code: 'x' } }))).status, 200, 'an answer that cannot be cached is still an answer')
})

test('map data is untrusted: only web links, no nameless, closed or duplicate entries', () => {
  const list = toBusinesses([
    el(1, { name: 'Far Gym', leisure: 'fitness_centre', website: 'javascript:alert(1)' }, 41.93),
    el(2, { name: 'Near Gym', leisure: 'fitness_centre', brand: 'Near', website: 'https://user:pw@evil.test' }),
    el(3, { name: 'Near Gym', leisure: 'fitness_centre', brand: 'Near' }),
    el(4, { leisure: 'fitness_centre' }), el(5, { name: 'Gone', shop: 'sports', disused: 'yes' }), el(6, { name: 'Park', leisure: 'park' }),
    { type: 'way', id: 7, center: { lat: 41.9, lon: -84.04 }, tags: { name: 'Bank', amenity: 'bank' } }, { type: 'way', id: 8, tags: { name: 'Nowhere', amenity: 'bank' } },
  ], center)
  assert.deepEqual(list.map((b) => b.name), ['Bank', 'Near Gym', 'Far Gym'])
  assert.deepEqual(list.map((b) => b.website), [null, null, null]); assert.equal(list[1].chain, true)
  const many = toBusinesses(Array.from({ length: 90 }, (_, i) => el(i, { name: `Bar ${i}`, amenity: 'bar' })), center)
  assert.equal(many.length, 40)
})

test('distance and query', () => {
  assert.ok(Math.abs(milesBetween({ lat: 0, lon: 0 }, { lat: 1, lon: 0 }) - 69.1) < 0.1)
  assert.match(overpassQuery(center, 3), /around:4828,41\.9,-84\.04/)
  assert.equal(categoryOf({ healthcare: 'alternative', 'healthcare:speciality': 'chiropractic' }), 'health')
  assert.equal(categoryOf({ healthcare: 'alternative' }), null)
})
