import { useEffect, useRef, useState } from 'react'
import { supabase } from './lib/supabase'
import { getRef, recordVisit } from './lib/analytics'
import { recordView } from './starter'

const CTA = 'Get my first pitch free'
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

/* ---------- Icons (outline only) ---------- */
const ICONS = {
  hourglass: ['M6 3h12M6 21h12', 'M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9'],
  blank: ['M5 3h14v18H5z', 'M9 8h6M9 12h3'],
  mail: ['M3 6h18v12H3z', 'M3 7l9 6 9-6'],
  pin: ['M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11Z', 'M12 7.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5Z'],
  tag: ['M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z', 'M7.5 6a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z'],
  store: ['M3 10l2-6h14l2 6Z', 'M4 10v10h16V10', 'M10 20v-5h4v5'],
  checklist: ['M10 6h10M10 12h10M10 18h10', 'M4 6l1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17'],
  grid: ['M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'],
  repeat: ['M17 2l4 4-4 4', 'M3 11V9a3 3 0 0 1 3-3h15', 'M7 22l-4-4 4-4', 'M21 13v2a3 3 0 0 1-3 3H3'],
  doc: ['M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8Z', 'M14 3v5h5', 'M9 13h6M9 17h6'],
  check: ['M5 12l4 4L19 6'],
  plus: ['M12 5v14M5 12h14'],
  x: ['M6 6l12 12M18 6L6 18'],
}
function Icon({ name, size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name].map((d) => <path key={d} d={d} />)}
    </svg>
  )
}

/* ---------- Enter animation ---------- */
function useReveal() {
  useEffect(() => {
    const els = document.querySelectorAll('.reveal')
    if (!('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) } })
    }, { rootMargin: '0px 0px -8% 0px' })
    els.forEach((e) => io.observe(e))
    return () => io.disconnect()
  }, [])
}
const stagger = (i, step = 60) => ({ transitionDelay: `${i * step}ms` })

/* ---------- Email capture ---------- */
function Success({ center }) {
  return (
    <div className={`success${center ? ' center' : ''}`} role="status">
      <strong><Icon name="check" /> You're on the founding roster.</strong>
      <p>When PitchKit opens for early access, you'll get an invite at this address and your first full pitch is free. Expect one update email before launch — nothing else.</p>
    </div>
  )
}

function Capture({ source, tier = null, center = false, autoFocus = false }) {
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState('idle')
  const hp = useRef(null)
  const id = `email-${source}`

  async function submit(e) {
    e.preventDefault()
    if (hp.current?.value) { setStatus('done'); return } // honeypot: drop silently
    const clean = email.trim().toLowerCase()
    if (!EMAIL_RE.test(clean)) { setStatus('invalid'); return }
    if (!supabase) { setStatus('error'); return }
    setStatus('sending')
    const { error } = await supabase.from('leads').insert({ email: clean, source, tier, ref: getRef() })
    // 23505 = already on the list (case-insensitive unique email): show the same success.
    setStatus(error && error.code !== '23505' ? 'error' : 'done')
  }

  if (status === 'done') return <Success center={center} />
  return (
    <form className={`capture${center ? ' center' : ''}`} onSubmit={submit} noValidate>
      <label htmlFor={id} className="hp" style={{ position: 'absolute' }}>Email address</label>
      <div className="capture-row">
        <input id={id} type="email" inputMode="email" autoComplete="email" placeholder="you@school.edu" required autoFocus={autoFocus}
          value={email} onChange={(e) => { setEmail(e.target.value); if (status !== 'sending') setStatus('idle') }}
          aria-invalid={status === 'invalid'} aria-describedby={`${id}-note`} />
        <button className="btn btn-primary" type="submit" disabled={status === 'sending'}>{CTA}</button>
      </div>
      <div className="hp" aria-hidden="true">
        <label htmlFor={`${id}-co`}>Company</label>
        <input id={`${id}-co`} name="company" type="text" tabIndex={-1} autoComplete="off" ref={hp} />
      </div>
      <p id={`${id}-note`} className="small" aria-live="polite">
        {status === 'invalid' && <span className="err">Enter a valid email address. </span>}
        {status === 'error' && <span className="err">That didn't go through — please try again. </span>}
        No spam, no selling your email — one launch invite and that's it.
      </p>
    </form>
  )
}

function Modal({ open, onClose }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = '' }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <button className="modal-x" onClick={onClose} aria-label="Close"><Icon name="x" size={20} /></button>
        <h3 id="modal-title">{open.tier ? `${open.tier} — founding-user early access` : 'Founding-user early access'}</h3>
        <p className="lede">Founding-user early access to PitchKit, plus your first full pitch — written, priced, with follow-up plan — free when we launch.</p>
        <Capture source={open.source} tier={open.tier} autoFocus />
      </div>
    </div>
  )
}

/* ---------- Hero illustration (code-built per art brief) ---------- */
function HeroArt() {
  const stripes = Array.from({ length: 8 }, (_, i) => i)
  return (
    <svg className="hero-art" viewBox="0 0 480 560" role="img" aria-label="A college athlete in warm-up gear, seen from behind, holding a printed one-page sponsor pitch outside a main-street storefront in late-afternoon light">
      <style>{`
        .f-bg{fill:var(--bg)} .f-sf{fill:var(--surface)} .f-bd{fill:var(--border)} .f-tx{fill:var(--text)} .f-mu{fill:var(--muted)} .f-ac{fill:var(--accent)}
        .s-sf{stroke:var(--surface)} .s-bd{stroke:var(--border)} .s-tx{stroke:var(--text)} .s-mu{stroke:var(--muted)}
      `}</style>
      <rect className="f-bg" width="480" height="560" />
      {/* facade */}
      <rect className="f-bd" y="30" width="480" height="380" />
      <rect className="f-sf s-bd" x="-2" y="30" width="484" height="22" strokeWidth="1" />
      <rect className="f-sf" x="-2" y="58" width="484" height="6" />
      {/* sign */}
      <rect className="f-tx" x="56" y="78" width="368" height="44" rx="4" />
      <text x="240" y="107" textAnchor="middle" className="f-sf" style={{ font: '800 17px Archivo, sans-serif', letterSpacing: '0.12em' }}>CEDAR VALLEY OUTFITTERS</text>
      {/* awning */}
      {stripes.map((i) => <rect key={i} className={i % 2 ? 'f-sf' : 'f-tx'} x={48 + i * 48} y="134" width="48" height="34" />)}
      {stripes.map((i) => <path key={`s${i}`} className={i % 2 ? 'f-sf' : 'f-tx'} d={`M${48 + i * 48} 168 q24 16 48 0 Z`} />)}
      {/* window + door with white trim */}
      <rect className="f-tx s-sf" x="62" y="196" width="232" height="186" strokeWidth="8" />
      <path className="s-sf" d="M178 196v186" strokeWidth="5" />
      <path className="s-sf" d="M90 220l60 60M110 214l70 70M206 220l60 60" strokeWidth="6" opacity="0.12" />
      <rect className="f-sf" x="80" y="330" width="80" height="40" rx="2" opacity="0.9" />
      <text x="120" y="355" textAnchor="middle" className="f-tx" style={{ font: '800 12px Archivo, sans-serif' }}>OPEN</text>
      <rect className="f-tx s-sf" x="326" y="196" width="94" height="214" strokeWidth="7" />
      <rect className="f-mu" x="342" y="214" width="62" height="90" opacity="0.55" />
      <circle className="f-sf" cx="408" cy="320" r="4" />
      {/* late-afternoon light raking across the facade */}
      <path className="f-sf" d="M0 30h170L0 300Z" opacity="0.35" />
      <path className="f-sf" d="M220 30h120L130 410H20Z" opacity="0.14" />
      {/* sidewalk */}
      <rect className="f-bd" y="410" width="480" height="150" opacity="0.6" />
      <rect className="f-sf" y="410" width="480" height="4" />
      <path className="s-bd" d="M0 470h480M120 414l-40 146M300 414l20 146" strokeWidth="2" />
      {/* long shadow */}
      <path className="f-tx" d="M232 560 L120 470 L210 456 L360 560 Z" opacity="0.12" />
      {/* athlete from behind */}
      <path className="f-tx s-sf" strokeWidth="3" d="M196 560c4-70 18-126 64-140 22-7 44-9 66-9s46 4 66 12c40 14 58 70 62 137Z" />
      <path className="s-mu" d="M222 470c-4 30-6 60-6 90M444 470c4 30 6 60 6 90" strokeWidth="5" />
      {/* hood + head */}
      <path className="f-tx s-sf" strokeWidth="3" d="M276 420c-8-24-8-54 6-76 14-22 34-30 52-30s38 8 50 28c14 22 14 54 4 78-20 10-44 14-60 14s-38-4-52-14Z" />
      <path className="s-mu" d="M286 418c14 8 30 12 48 12s34-4 46-12" strokeWidth="3" fill="none" />
      <path className="s-mu" d="M334 430v130" strokeWidth="2" opacity="0.7" />
      {/* near arm reaching forward to the page */}
      <path className="f-tx s-sf" strokeWidth="3" d="M262 432c-30 14-58 42-72 74l26 14c14-26 36-46 60-58Z" />
      {/* the printed pitch, visible over the shoulder */}
      <g transform="rotate(-9 160 470)">
        <rect className="f-sf s-bd" x="72" y="372" width="164" height="210" rx="3" strokeWidth="2" />
        <text x="88" y="400" className="f-tx" style={{ font: '800 11px Archivo, sans-serif' }}>SPONSOR PITCH</text>
        <text x="88" y="416" className="f-mu" style={{ font: '400 9px Inter, sans-serif' }}>Larsen Motors · Waverly, IA</text>
        <text x="88" y="446" className="f-ac" style={{ font: '800 22px Archivo, sans-serif' }}>$300/mo</text>
        {[464, 476, 488, 506, 518, 530].map((y, i) => <rect key={y} className="f-bd" x="88" y={y} width={i % 3 === 2 ? 84 : 128} height="5" rx="2" />)}
        <rect className="f-sf s-bd" x="88" y="544" width="132" height="24" rx="3" strokeWidth="1.5" />
        <rect className="f-mu" x="96" y="553" width="60" height="5" rx="2" opacity="0.6" />
      </g>
      {/* hands */}
      <ellipse className="f-mu" cx="214" cy="512" rx="9" ry="6" transform="rotate(-30 214 512)" />
      <ellipse className="f-mu" cx="76" cy="470" rx="8" ry="6" transform="rotate(-70 76 470)" />
    </svg>
  )
}

/* ---------- Content (verbatim from brief) ---------- */
const PAINS = [
  ['hourglass', 'The big platforms are built for Power Five rosters with 100K followers. You wait for inbound that never comes.'],
  ['blank', 'You stare at a blank Canva template wondering what a gym owner actually wants to read.'],
  ['mail', "You send one cold email, hear nothing, and never follow up — because you have no system, not because they said no."],
  ['pin', 'Meanwhile the pizza shop two blocks from campus would say yes — if someone handed them a clear offer with a price on it.'],
]
const STEPS = [
  ['Fill out one short form.', 'Your sport, school, season stats, follower count, and the kind of business you want to pitch. Five minutes, no blank page.'],
  ['Get your pitch.', 'A one-page pitch to a named local business with a dollar ask, specific deliverables, and the email written out — ready to send or print.'],
  ['Work the follow-up plan.', 'Your tracker tells you exactly when to bump, when to call, and when to move on to the next business. Deals close on the follow-up, not the first email.'],
]
const INTAKE = [
  ['Sport', 'Wrestling (157 lbs)'],
  ['School', 'Wartburg College, Waverly, IA (D3)'],
  ['Season', '28–4, 3rd at the D3 national tournament'],
  ['Followers', '2,400 on Instagram, mostly Cedar Valley local'],
  ['Target', 'auto dealership near campus'],
]
const BENEFITS = [
  ['tag', 'A real dollar ask', 'Every pitch names a price and what the business gets for it, so the owner can say yes without guessing.'],
  ['store', 'Written for the business, not about you', 'Your stats get framed as their local reach: their customers, their zip code.'],
  ['checklist', 'A follow-up system', "Sent, replied, meeting, closed. You always know who's next and when."],
  ['grid', 'Category-smart templates', 'A dealership pitch and a smoothie-shop pitch are different pitches. Pick the category, get the right angle.'],
  ['repeat', 'Unlimited swings', 'Pitch ten businesses, not one. Local deals are a numbers game, and now you have the numbers.'],
  ['doc', 'Looks like you mean business', "Clean shareable page or PDF. No clip art, no copied template a sponsor has seen five times."],
]
const TIERS = [
  { name: 'Free Pitch', price: '$0', per: '', best: 'trying it before your next practice.', items: ['1 full pitch to one local business', 'Your pitch as a shareable page', 'Follow-up plan included'], btn: CTA },
  { name: 'Athlete Pro', price: '$15', per: '/mo', rec: true, best: 'athletes serious about landing 2–3 local deals this season.', items: ['Unlimited pitches, every business category', 'Prospect tracker with follow-up reminders', 'Shareable pitch pages + PDF export', 'Email support from a real person'], btn: 'Save my Athlete Pro spot' },
  { name: 'Team License', price: '$2,500', per: '/yr', best: 'D3, NAIA, and JUCO athletic departments covering the whole roster.', items: ['Every athlete on roster, unlimited pitches', 'All Athlete Pro features for each athlete', 'Priority support for your staff', 'Roster-size pricing — one flat fee, no per-seat math'], btn: 'Reserve a team license' },
]
const FAQS = [
  ['Is PitchKit available right now?', "Not yet — we're opening early access to founding users soon. Sign up and you'll get an invite when we open, plus your first pitch free. No card, no commitment."],
  ['Why would a business sponsor someone with 2,000 followers?', "Because your 2,000 followers live in their town. A local gym doesn't need national reach — it needs 800 fans at your home meet and your face in their window. Local deals are about zip code, not follower count."],
  ["Can't I just use Canva or ChatGPT for free?", "You can make a pretty PDF for free. What you can't get free is a pitch with a priced offer a business can evaluate, plus the tracker that makes sure you follow up on day 4 and day 10 — which is where deals actually close."],
  ["Do I need my school's permission to do local NIL deals?", "Rules vary by school and division, so check with your compliance or athlete-development office first. PitchKit keeps a clean record of every pitch and deal, which makes any reporting your school requires much easier. We don't give legal or compliance advice."],
  ["I'm not a salesperson. What if I freeze on the follow-up?", "That's exactly why the follow-up plan is written for you — the day-4 bump, the day-10 call script, the day-14 close-or-move-on note. You never have to figure out what to say next."],
  ['How does the team license work for an athletic department?', "One flat $2,500/year covers every athlete on your roster — about what one comparable platform charges minus a thousand dollars, with no per-athlete fees. Sign up with your school email and we'll contact you about a pilot."],
]

function Faq() {
  const [open, setOpen] = useState(-1)
  return (
    <div className="faq">
      {FAQS.map(([q, a], i) => (
        <div className="faq-item reveal" style={stagger(i, 40)} key={q}>
          <button className="faq-q" aria-expanded={open === i} aria-controls={`faq-${i}`} id={`faq-q-${i}`} onClick={() => setOpen(open === i ? -1 : i)}>
            {q}<Icon name="plus" size={22} />
          </button>
          <div className={`faq-a${open === i ? ' open' : ''}`} id={`faq-${i}`} role="region" aria-labelledby={`faq-q-${i}`}>
            <div><p>{a}</p></div>
          </div>
        </div>
      ))}
    </div>
  )
}

export default function App() {
  const [modal, setModal] = useState(null)
  useReveal()
  // recordVisit feeds the signup_funnel view, recordView feeds /admin/stats
  useEffect(() => { recordVisit(); recordView('/') }, [])
  const openModal = (source, tier = null) => setModal({ source, tier })

  return (
    <>
      <header className="nav">
        <nav className="wrap" aria-label="Main">
          <a href="#top" className="brand"><img src="/logo.svg" alt="" width="28" height="28" />PitchKit</a>
          <ul className="nav-links">
            <li><a href="#how">How it works</a></li>
            <li><a href="#pricing">Pricing</a></li>
            <li><a href="#faq">FAQ</a></li>
          </ul>
          <button className="btn btn-primary" onClick={() => openModal('nav')}>{CTA}</button>
        </nav>
      </header>

      <main id="top">
        {/* 1. HERO — background, split */}
        <section className="hero">
          <div className="wrap">
            <div>
              <h1 className="reveal" style={stagger(0)}>Turn your season stats into a local sponsor pitch</h1>
              <p className="lede reveal" style={stagger(1)}>Built for D2, D3, NAIA, and JUCO athletes — get a ready-to-send pitch to a real business near campus.</p>
              <div className="reveal" style={stagger(2)}><Capture source="hero" /></div>
              <p className="hero-cred reveal" style={stagger(3)}><span className="num">19,061</span> small-college athletes signed a commercial NIL deal last year — up from <span className="num">1,892</span> the year before. The deals are out there. The pitch is the missing piece.</p>
            </div>
            <div className="reveal" style={stagger(2)}><HeroArt /></div>
          </div>
        </section>

        {/* 2. PROBLEM — surface */}
        <section className="band surface" aria-labelledby="problem-h">
          <div className="wrap">
            <div className="band-head"><h2 id="problem-h">NIL was supposed to include you</h2></div>
            <ul className="pains">
              {PAINS.map(([icon, text], i) => (
                <li key={icon} className="reveal" style={stagger(i)}><Icon name={icon} /><p>{text}</p></li>
              ))}
            </ul>
          </div>
        </section>

        {/* 3. HOW IT WORKS — background */}
        <section className="band" id="how" aria-labelledby="how-h">
          <div className="wrap">
            <div className="band-head"><h2 id="how-h">From intake form to signed deal</h2></div>
            <ol className="steps">
              {STEPS.map(([t, d], i) => (
                <li key={t} className="card reveal" style={stagger(i)}>
                  <span className="step-n">{i + 1}</span>
                  <h3>{t}</h3>
                  <p>{d}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* DEMO MOMENT — surface */}
        <section className="band surface" aria-labelledby="demo-h">
          <div className="wrap">
            <div className="band-head"><h2 id="demo-h">Here's a real example — a D3 wrestler's intake on the left, the pitch a dealership owner reads on the right.</h2></div>
            <div className="demo">
              <div className="panel reveal" style={stagger(0)}>
                <div className="panel-title">What you tell us</div>
                <dl className="intake">
                  {INTAKE.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
                </dl>
              </div>
              <div className="panel reveal" style={stagger(1)}>
                <div className="panel-title">What the sponsor gets</div>
                <div className="email">
                  <p className="email-subj">Subject: <b>Sponsorship idea from a Wartburg wrestler — $300/month, Waverly customers</b></p>
                  <p>Hi Mr. Larsen — I'm Jake Dolan. I wrestle 157 for Wartburg: 28–4 this season, 3rd at the D3 national tournament. My 2,400 Instagram followers are mostly Waverly and Cedar Valley people — your exact customer base.</p>
                  <p>Here's what <span className="num">$300/month</span> gets Larsen Motors:</p>
                  <ul>
                    <li>2 Instagram posts per month from your lot — my truck search, your inventory</li>
                    <li>Your logo on my warm-up gear at every home dual (avg. 800 fans)</li>
                    <li>One Saturday appearance at a test-drive or tent event per month</li>
                  </ul>
                  <p>I can start before the conference tournament, when local coverage peaks. Free this Thursday or Friday to talk for 10 minutes?</p>
                  <p>— Jake</p>
                </div>
                <div className="plan">
                  <h4>YOUR FOLLOW-UP PLAN</h4>
                  <ol>
                    <li><b>Day 4</b><span>short reply bump ("Want me to swing by instead?")</span></li>
                    <li><b>Day 10</b><span>phone call to the dealership, ask for Mr. Larsen by name</span></li>
                    <li><b>Day 14</b><span>final note, then mark dead and pitch the next business</span></li>
                  </ol>
                </div>
              </div>
            </div>
            <div className="demo-cta">
              <h3>Want this for your season?</h3>
              <Capture source="demo" center />
            </div>
          </div>
        </section>

        {/* 4. BENEFITS — background */}
        <section className="band" aria-labelledby="ben-h">
          <div className="wrap">
            <div className="band-head"><h2 id="ben-h">Everything the pitch needs, nothing it doesn't</h2></div>
            <div className="benefits">
              {BENEFITS.map(([icon, t, d], i) => (
                <div key={t} className="benefit reveal" style={stagger(i % 3)}>
                  <Icon name={icon} size={28} />
                  <h3>{t}</h3>
                  <p>{d}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 5. PRICING — surface */}
        <section className="band surface" id="pricing" aria-labelledby="price-h">
          <div className="wrap">
            <div className="band-head center"><h2 id="price-h">Priced for a college budget</h2></div>
            <div className="tiers">
              {TIERS.map((t, i) => (
                <div key={t.name} className={`tier reveal${t.rec ? ' rec' : ''}`} style={stagger(i)}>
                  {t.rec && <span className="badge">Recommended</span>}
                  <h3>{t.name}</h3>
                  <p className="price">{t.price}<span>{t.per}</span></p>
                  <p className="best">Best for: {t.best}</p>
                  <ul>{t.items.map((it) => <li key={it}><Icon name="check" size={16} /><span>{it}</span></li>)}</ul>
                  <button className={`btn ${t.rec ? 'btn-primary' : 'btn-secondary'}`} onClick={() => openModal('pricing', t.name)}>{t.btn}</button>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 6. FAQ — background */}
        <section className="band" id="faq" aria-labelledby="faq-h">
          <div className="wrap">
            <div className="band-head"><h2 id="faq-h">Questions, answered</h2></div>
            <Faq />
          </div>
        </section>

        {/* 7. FINAL CTA — surface */}
        <section className="band surface final" aria-labelledby="final-h">
          <div className="wrap">
            <h2 id="final-h" className="reveal">Your season already did the hard part. Send the pitch that turns it into a deal.</h2>
            <p className="lede reveal" style={stagger(1)}>Founding users get early access and their first full pitch free — no card, cancel nothing because you've committed to nothing.</p>
            <div className="reveal" style={stagger(2)}><Capture source="final" center /></div>
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="wrap small">
          <span>© 2026 PitchKit</span>
          <span>Built for D2, D3, NAIA, and JUCO athletes.</span>
          <span>Developed by Mad Mallard Solutions · <a href="https://github.com/drakeg/pitchkit/blob/main/LICENSE">MIT License</a> · <a href="/privacy">Remove your data</a></span>
        </div>
      </footer>

      <Modal open={modal} onClose={() => setModal(null)} />
    </>
  )
}
