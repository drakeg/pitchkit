// Run by selfhost/stripe-setup.sh. Prints the new settings on stdout for the script to store
// in .env, and progress on stderr. Never run it by hand in a shared terminal: stdout holds a secret.
import Stripe from 'stripe'
import { cents, setupStripe } from '../../supabase/functions/_shared/stripe-setup.js'

const env = process.env
try {
  const made = await setupStripe(new Stripe(env.STRIPE_SECRET_KEY), {
    site: env.SITE_URL, webhookUrl: `${env.SITE_URL}/functions/v1/stripe-webhook`,
    pro: cents(env.PRO_PRICE || '15'), team: cents(env.TEAM_PRICE || '2500'), log: console.error,
  })
  for (const [k, v] of Object.entries(made)) console.log(`${k}=${v}`)
} catch (e) { console.error(`Stripe setup stopped: ${e.message}`); process.exit(1) }
