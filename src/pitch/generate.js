// Pitch generation behind a provider adapter. Providers take (profile, business) and
// resolve to a pitch object. 'template' is built in and needs no external service.
// An AI provider must run server-side (its key can never ship in the browser bundle);
// register it here and select it with VITE_PITCH_PROVIDER.

import { fill, TEMPLATES } from './templates.js'

export const DIVISIONS = ['NCAA D2', 'NCAA D3', 'NAIA', 'JUCO']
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
  if (!Object.hasOwn(TEMPLATES, business.category)) errs.push('Pick a business category.')
  return errs
}

const article = (word) => (/^[aeiou]/i.test(word) ? 'an' : 'a')

function templateProvider(profile, business) {
  const t = TEMPLATES[business.category]
  const [name, school, sport, biz] = [profile.name, profile.school, profile.sport, business.name].map((v) => v.trim())
  const first = name.split(/\s+/)[0]
  const say = (text) => fill(text, { business: biz, school, sport, first })
  const position = profile.position?.trim()
  const where = business.location?.trim() ? ` in ${business.location.trim()}` : ''
  const hi = `Hi ${business.contact?.trim() || 'there'}`
  const reach = Number(profile.followers) > 0 ? `${Number(profile.followers).toLocaleString('en-US')} followers` : 'my campus and team network'
  const price = priceFor(profile)
  const highlight = profile.highlights?.trim()
  return {
    subject: say(t.subject),
    opener: `${hi}, I'm ${name},${position ? ` ${article(position)} ${position}` : ''} on the ${school} ${sport} team (${profile.division}). I'd like to ${fill(t.why, { business: `${biz}${where}` })}.${highlight ? ` This season: ${highlight}.` : ''}`,
    offer: [
      `Exposure to ${reach}, plus teammates and fans who follow our season`,
      ...t.offer.map(say),
      `A simple tracked offer (code "${first.toUpperCase()}10") so you can count the customers it brings in`,
    ],
    ask: { amount: price, term: 'one month', note: `$${price} for one month, or $${round25(price * 0.75)} plus ${article(t.trade)} ${t.trade} if you prefer a mix of cash and trade.` },
    deliverables: [...t.deliverables.map(say), 'Your business tagged in every post and story', 'A short results recap at the end: views, code uses, comments'],
    followUp: [
      { day: 4, message: `${hi}, following up on the partnership idea I sent for ${biz}. ${say(t.day4)}. Happy to adjust the price or the plan to fit. — ${first}` },
      { day: 10, message: `Last note from me: I'm lining up my local partners for the month. If ${biz} wants in at $${price}, reply here and I'll send dates. Thanks either way! — ${first}` },
    ],
    closing: `Could we try this for one month? If it doesn't bring in customers, there's no pressure to continue. Thanks, ${name}`,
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
