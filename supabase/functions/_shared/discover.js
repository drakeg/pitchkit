// Business discovery near a campus: OpenStreetMap data through Nominatim (place name to
// coordinates) and Overpass (businesses around it). Plain JS with fetch passed in, shared by
// the Supabase edge function and the self-hosted `functions` service.
//
// Public servers' rules: at most one request a second, a User-Agent that names the site, cached
// results and a visible "© OpenStreetMap contributors" credit. The database spaces the requests.

export const RADII = [1, 3, 5, 10] // miles
const METERS = 1609.34
const PER_CATEGORY = 40

export function discoveryConfig(get) {
  const site = get('SITE_URL') || 'https://pitchkit-topaz.vercel.app'
  return {
    off: get('DISCOVERY') === 'off',
    nominatim: (get('NOMINATIM_URL') || 'https://nominatim.openstreetmap.org').replace(/\/$/, ''),
    overpass: get('OVERPASS_URL') || 'https://overpass-api.de/api/interpreter',
    userAgent: `PitchKit/1.0 (${site}; https://github.com/drakeg/pitchkit)`,
  }
}

// OSM tags -> the pitch categories in src/pitch/templates.js. First match wins.
const RULES = [
  ['pizza', (t) => /^(restaurant|fast_food)$/.test(t.amenity) && /pizza/.test(t.cuisine ?? '')],
  ['coffee', (t) => /^(cafe|ice_cream|juice_bar)$/.test(t.amenity) || /^(coffee|tea)$/.test(t.shop) || (t.amenity === 'fast_food' && /coffee|juice|smoothie|bubble_tea/.test(t.cuisine ?? ''))],
  ['restaurant', (t) => /^(restaurant|bar|pub|fast_food)$/.test(t.amenity)],
  ['gym', (t) => t.leisure === 'fitness_centre'],
  ['carwash', (t) => t.amenity === 'car_wash'],
  ['auto', (t) => /^(car|car_repair|car_parts|tyres|motorcycle)$/.test(t.shop)],
  ['salon', (t) => /^(hairdresser|beauty|tattoo)$/.test(t.shop)],
  ['dentist', (t) => t.amenity === 'dentist' || t.healthcare === 'dentist'],
  ['health', (t) => t.healthcare === 'physiotherapist' || /chiropract/.test(`${t['healthcare:speciality'] ?? ''} ${t.healthcare ?? ''}`)],
  ['retail', (t) => /^(sports|outdoor|clothes|shoes|boutique|gift|bicycle)$/.test(t.shop)],
  ['insurance', (t) => /^(insurance|estate_agent)$/.test(t.office) || t.amenity === 'bank'],
  ['housing', (t) => /^(hotel|motel|guest_house)$/.test(t.tourism)],
  ['service', (t) => /^(electrician|plumber|hvac|gardener|painter|roofer|carpenter|cleaning)$/.test(t.craft) || /^(laundry|dry_cleaning)$/.test(t.shop)],
  ['other', (t) => /^(bakery|butcher|florist|furniture|hardware|books|pet|jewelry|music|video_games|deli)$/.test(t.shop) || /^(cinema)$/.test(t.amenity) || t.leisure === 'bowling_alley'],
]
export const categoryOf = (tags) => RULES.find(([, is]) => is(tags))?.[0] ?? null

export function overpassQuery({ lat, lon }, miles) {
  const at = `(around:${Math.round(miles * METERS)},${lat},${lon})`
  const any = (key, values) => `nwr["name"]["${key}"~"^(${values})$"]${at};`
  return `[out:json][timeout:25];(${[
    any('amenity', 'restaurant|fast_food|bar|pub|cafe|ice_cream|juice_bar|car_wash|dentist|bank|cinema'),
    any('shop', 'coffee|tea|car|car_repair|car_parts|tyres|motorcycle|hairdresser|beauty|tattoo|sports|outdoor|clothes|shoes|boutique|gift|bicycle|laundry|dry_cleaning|bakery|butcher|florist|furniture|hardware|books|pet|jewelry|music|video_games|deli'),
    any('leisure', 'fitness_centre|bowling_alley'),
    any('healthcare', 'dentist|physiotherapist|chiropractor|alternative'),
    any('office', 'insurance|estate_agent'),
    any('tourism', 'hotel|motel|guest_house'),
    any('craft', 'electrician|plumber|hvac|gardener|painter|roofer|carpenter|cleaning'),
  ].join('')});out center 4000;`
}

export function milesBetween(a, b) {
  const rad = Math.PI / 180
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lon - a.lon) * rad / 2) ** 2
  return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(h)))
}

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '') || null
// Anyone can edit the map, so only a plain web address may become a link.
function webAddress(v) {
  const s = text(v, 300)
  if (!s) return null
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`)
    return /^https?:$/.test(u.protocol) && u.hostname.includes('.') && !u.username ? u.href : null
  } catch { return null }
}

// Overpass elements -> nearest businesses, at most PER_CATEGORY of each category.
export function toBusinesses(elements, center) {
  const found = []
  const names = new Set()
  for (const e of elements ?? []) {
    const t = e.tags ?? {}
    const at = { lat: e.lat ?? e.center?.lat, lon: e.lon ?? e.center?.lon }
    const name = text(t.name, 120); const category = categoryOf(t)
    if (!name || !category || !Number.isFinite(at.lat) || !Number.isFinite(at.lon)) continue
    if (t.disused === 'yes' || t.abandoned === 'yes' || t.opening_hours === 'closed') continue
    found.push({
      id: `${e.type}/${e.id}`, name, category, miles: Math.round(milesBetween(center, at) * 10) / 10,
      address: text([t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' '), 120),
      town: text(t['addr:city'], 80),
      phone: text(t.phone ?? t['contact:phone'], 40), website: webAddress(t.website ?? t['contact:website']),
      // National brands rarely sign a local athlete; the page hides them unless asked.
      chain: Boolean(t.brand || t['brand:wikidata']),
    })
  }
  found.sort((a, b) => a.miles - b.miles || a.name.localeCompare(b.name))
  const used = {}
  return found.filter((b) => {
    // The same shop is often mapped twice, as a point and as a building.
    const key = `${b.name.toLowerCase()}|${b.category}|${b.miles}`
    if (names.has(key)) return false
    names.add(key)
    const slot = `${b.category}|${b.chain}`
    used[slot] = (used[slot] ?? 0) + 1
    return used[slot] <= PER_CATEGORY
  })
}

const reply = (status, body) => ({ status, body })
const BUSY = 'The map service is busy. Try again in a minute, or type the business in yourself.'

// body: { near: 'Adrian College, Adrian MI', miles: 3 }
export async function handleDiscover(body, user, { db, cfg, fetch = globalThis.fetch, sleep = (ms) => new Promise((r) => { setTimeout(r, ms) }), log = console.error }) {
  if (cfg.off) return reply(503, { error: 'Business search is turned off on this site.' })
  const near = String(body?.near ?? '').trim().replace(/\s+/g, ' ')
  const miles = Number(body?.miles ?? 3)
  if (near.length < 3 || near.length > 120) return reply(400, { error: 'Enter your campus or town, such as "Adrian College, Adrian MI".' })
  if (!RADII.includes(miles)) return reply(400, { error: 'Pick a distance from the list.' })
  const key = `v1|${miles}|${near.toLowerCase()}`

  const rpc = async (name, args) => {
    const { data, error } = await db.rpc(name, args)
    if (error) throw new Error(`${name} failed: ${error.code ?? ''}`)
    return data
  }
  const ask = async (step, url, init = {}, ms = 10_000) => {
    const res = await fetch(url, { ...init, headers: { 'User-Agent': cfg.userAgent, Accept: 'application/json', ...init.headers }, signal: AbortSignal.timeout(ms) })
    if (!res.ok) throw new Error(`${step} answered ${res.status}`)
    return res.json()
  }

  try {
    const turn = await rpc('discovery_begin', { p_user_id: user.id, p_key: key })
    if (turn.result) return reply(200, turn.result)
    if (turn.limited) return reply(429, { error: 'Too many searches in the last hour. Please try again later.' })
    if (turn.wait_ms > 8000) return reply(503, { error: BUSY })
    if (turn.wait_ms > 0) await sleep(turn.wait_ms)

    const query = new URLSearchParams({ q: near, format: 'jsonv2', limit: '1', countrycodes: 'us,ca', 'accept-language': 'en' })
    const [hit] = await ask('nominatim', `${cfg.nominatim}/search?${query}`)
    const center = { lat: Number(hit?.lat), lon: Number(hit?.lon) }
    if (!hit || !Number.isFinite(center.lat) || !Number.isFinite(center.lon)) {
      return reply(404, { error: `Couldn't find "${near}" on the map. Add the town and state, such as "Adrian MI".` })
    }
    const found = await ask('overpass', cfg.overpass, {
      method: 'POST', body: new URLSearchParams({ data: overpassQuery(center, miles) }),
    }, 30_000)
    // Overpass reports a timeout inside a 200 answer.
    if (/error/i.test(found.remark ?? '')) throw new Error('overpass timed out')
    const result = { place: text(hit.display_name, 200) ?? near, miles, businesses: toBusinesses(found.elements, center) }
    // The answer is still good if it can't be kept.
    await rpc('discovery_store', { p_key: key, p_result: result }).catch((e) => log('discover:', e.message))
    return reply(200, result)
  } catch (e) {
    // Never log what was searched for.
    log('discover failed:', e.name === 'TimeoutError' ? 'timeout' : e.cause?.code ?? e.message)
    return reply(502, { error: BUSY })
  }
}
