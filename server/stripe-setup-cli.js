// Creates the products, prices, customer portal settings and webhook in your Stripe account.
//   STRIPE_SECRET_KEY=sk_test_... SITE_URL=https://<your site> npm run --silent stripe:setup > .env.stripe
// Prints the settings to store on stdout (one is a secret, so send it to a file) and progress on
// stderr. Self-hosted installs use ./selfhost/stripe-setup.sh, which runs this and fills in .env.
import Stripe from 'stripe'
import { cents, setupStripe } from './stripe-setup.js'

const env = process.env
const site = (env.SITE_URL ?? '').replace(/\/$/, '')
const stop = (m) => { console.error(`Stripe setup stopped: ${m}`); process.exit(1) }
if (!/^https:\/\//.test(site)) stop('set SITE_URL to the public https:// address.')
if (!/^(sk|rk)_/.test(env.STRIPE_SECRET_KEY ?? '')) stop('set STRIPE_SECRET_KEY.')
if (/_live_/.test(env.STRIPE_SECRET_KEY) && !env.PRO_PRICE) stop('live keys are refused here. Use a test key (sk_test_...).')
try {
  const made = await setupStripe(new Stripe(env.STRIPE_SECRET_KEY), {
    site, webhookUrl: `${site}/api/stripe-webhook`, pro: cents(env.PRO_PRICE || '15'), team: cents(env.TEAM_PRICE || '2500'), log: console.error,
  })
  for (const [k, v] of Object.entries(made)) console.log(`${k}=${v}`)
} catch (e) { stop(e.message) }
