// Pitch generation behind a provider adapter. Providers take (profile, business) and
// resolve to a pitch object. 'template' is built in and needs no external service.
// An AI provider must run server-side (its key can never ship in the browser bundle);
// register it here and select it with VITE_PITCH_PROVIDER.

export const DIVISIONS = ['NCAA D2', 'NCAA D3', 'NAIA', 'JUCO']
export const CATEGORIES = {
  restaurant: { label: 'Restaurant / pizza / food', hook: 'game-day crowds looking for a place to eat', extra: 'Team-night special promoted to teammates and the athletic department', perk: 'meal' },
  coffee: { label: 'Coffee shop / smoothies', hook: 'students who need a study and pre-game spot', extra: 'A "my order" post featuring a named drink for one week', perk: 'drink' },
  gym: { label: 'Gym / fitness / training', hook: 'people who want to train like a college athlete', extra: 'One filmed workout at your facility, posted as a Reel', perk: 'session' },
  auto: { label: 'Auto / car wash / tires', hook: 'students and parents driving to campus every week', extra: 'Before-and-after car post with your location tagged', perk: 'wash or service' },
  salon: { label: 'Salon / barber / beauty', hook: 'students who book before games, formals and photos', extra: 'Game-day look post with your shop tagged', perk: 'cut or service' },
  health: { label: 'Dentist / chiro / physical therapy', hook: 'families in town who trust local athletes', extra: 'Short "how I stay healthy in season" video at your office', perk: 'visit' },
  retail: { label: 'Retail / sporting goods / boutique', hook: 'students and fans shopping for school gear', extra: 'Try-on or gear-check post featuring two of your products', perk: 'item' },
  other: { label: 'Other local business', hook: 'the campus community and local fans', extra: 'One custom post built around your best-selling product', perk: 'purchase' },
}

const DIV_MULT = { 'NCAA D2': 1.2, 'NCAA D3': 0.9, NAIA: 1.0, JUCO: 0.8 }
const round25 = (n) => Math.max(100, Math.round(n / 25) * 25)

export function priceFor(profile) {
  const reach = Math.max(0, Number(profile.followers) || 0)
  return round25((150 + Math.min(reach, 20000) * 0.02) * (DIV_MULT[profile.division] || 1))
}

export function validate(profile, business) {
  const errs = []
  for (const k of ['name', 'school', 'sport']) if (!String(profile[k] || '').trim()) errs.push(`Add your ${k}.`)
  if (!DIVISIONS.includes(profile.division)) errs.push('Pick your division.')
  if (!String(business.name || '').trim()) errs.push('Add the business name.')
  if (!CATEGORIES[business.category]) errs.push('Pick a business category.')
  return errs
}

function templateProvider(profile, business) {
  const c = CATEGORIES[business.category]
  const first = profile.name.trim().split(/\s+/)[0]
  const pos = profile.position ? ` ${profile.position.trim()}` : ''
  const where = business.location ? ` in ${business.location.trim()}` : ''
  const reach = Number(profile.followers) > 0 ? `${Number(profile.followers).toLocaleString('en-US')} followers` : 'my campus and team network'
  const price = priceFor(profile)
  const highlight = profile.highlights?.trim()
  return {
    subject: `${profile.school.trim()} ${profile.sport.trim()} x ${business.name.trim()}: a one-month local partnership`,
    opener: `Hi ${business.contact?.trim() || 'there'}, I'm ${profile.name.trim()},${pos ? ` a${pos} on` : ' on'} the ${profile.school.trim()} ${profile.sport.trim()} team (${profile.division}). ${business.name.trim()}${where} is already a place my teammates and I know, and I'd like to send ${c.hook} your way.${highlight ? ` This season: ${highlight}.` : ''}`,
    offer: [
      `Exposure to ${reach}, plus teammates and fans who follow our season`,
      `Content made by a real local athlete, which you can reuse on your own pages`,
      `A simple tracked offer (code "${first.toUpperCase()}10") so you can count the customers it brings in`,
    ],
    ask: { amount: price, term: 'one month', note: `$${price} for one month, or $${round25(price * 0.75)} plus a ${c.perk} credit if you prefer a mix of cash and product.` },
    deliverables: [
      '2 Instagram or TikTok posts tagging your business',
      '3 stories across the month, one on a game day',
      c.extra,
      `One in-person visit to ${business.name.trim()} (photo with staff, posted)`,
      'A short results recap at the end: views, code uses, comments',
    ],
    followUp: [
      { day: 4, message: `Hi ${business.contact?.trim() || 'there'}, following up on the partnership idea I sent for ${business.name.trim()}. Happy to adjust the deliverables or price to fit, and I can start this week. — ${first}` },
      { day: 10, message: `Last note from me: I'm lining up my local partners for the month. If ${business.name.trim()} wants in at $${price}, reply here and I'll send dates. Thanks either way! — ${first}` },
    ],
    closing: `Could we try this for one month? If it doesn't bring in customers, there's no pressure to continue. Thanks, ${profile.name.trim()}`,
  }
}

const PROVIDERS = { template: templateProvider }

export async function generatePitch(profile, business, provider = import.meta.env?.VITE_PITCH_PROVIDER || 'template') {
  const errs = validate(profile, business)
  if (errs.length) throw new Error(errs.join(' '))
  const run = PROVIDERS[provider]
  if (!run) throw new Error(`Pitch provider "${provider}" is not configured.`)
  const pitch = await run(profile, business)
  if (!(pitch?.ask?.amount > 0) || !pitch.deliverables?.length) throw new Error('The pitch came back without a price or deliverables.')
  return pitch
}

export function pitchAsText(p) {
  return [
    `Subject: ${p.subject}`, '', p.opener, '', 'What you get:', ...p.offer.map((o) => `- ${o}`), '',
    `The ask: ${p.ask.note}`, '', 'Deliverables:', ...p.deliverables.map((d) => `- ${d}`), '', p.closing,
  ].join('\n')
}
