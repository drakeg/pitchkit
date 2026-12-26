// One-time TEST-MODE setup for a Supabase deployment: products, prices, customer portal and webhook.
//   STRIPE_SECRET_KEY=sk_test_... SUPABASE_URL=https://<ref>.supabase.co npm run stripe:setup
// Writes the function secrets to supabase/functions/.env.stripe (gitignored) and prints no secret.
// Self-hosted installs use ./selfhost/stripe-setup.sh instead.
import { existsSync, writeFileSync } from 'node:fs'
import Stripe from 'stripe'
import { setupStripe } from '../supabase/functions/_shared/stripe-setup.js'

const key = process.env.STRIPE_SECRET_KEY ?? ''
const url = (process.env.SUPABASE_URL ?? '').replace(/\/$/, '')
const site = (process.env.SITE_URL ?? 'https://pitchkit-topaz.vercel.app').replace(/\/$/, '')
const out = new URL('../supabase/functions/.env.stripe', import.meta.url)
const stop = (m) => { console.error(m); process.exit(1) }
if (!/^(sk|rk)_test_/.test(key)) stop('Set STRIPE_SECRET_KEY to a test-mode key (sk_test_...). Live keys are refused.')
if (!/^https:\/\//.test(url)) stop('Set SUPABASE_URL to your project URL.')
if (existsSync(out)) stop('supabase/functions/.env.stripe already exists. Move it away to run setup again.')

const made = await setupStripe(new Stripe(key), { site, webhookUrl: `${url}/functions/v1/stripe-webhook`, log: console.log })
writeFileSync(out, Object.entries({ STRIPE_SECRET_KEY: key, SITE_URL: site, ...made }).map(([k, v]) => `${k}=${v}\n`).join(''), { mode: 0o600 })
console.log('Wrote supabase/functions/.env.stripe. Next: supabase secrets set --env-file supabase/functions/.env.stripe')
