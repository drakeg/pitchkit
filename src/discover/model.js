export const DISTANCES = [1, 3, 5, 10] // miles; the server accepts only these

// `category` is '' for all. Results arrive nearest first and stay that way.
export function filterBusinesses(list, { category = '', chains = false } = {}) {
  return list.filter((b) => (chains || !b.chain) && (!category || b.category === category))
}

export function countByCategory(list, chains) {
  const n = {}
  for (const b of list) if (chains || !b.chain) n[b.category] = (n[b.category] ?? 0) + 1
  return n
}

// What the pitch builder needs. The place name is the fallback when the map has no town.
export const toPitchBusiness = (b, near) => ({ name: b.name, category: b.category, location: b.town ?? near ?? '', contact: '' })

export const toProspect = (b) => ({
  business_name: b.name.slice(0, 120), contact: [b.phone, b.website].filter(Boolean).join(' · ').slice(0, 200) || null, status: 'drafted',
})

export const mapUrl = (b) => `https://www.openstreetmap.org/${b.id}`
export const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()
