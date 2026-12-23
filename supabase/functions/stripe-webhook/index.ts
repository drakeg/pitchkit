// Receives Stripe events and mirrors subscription state into the database.
// Deploy with --no-verify-jwt: Stripe authenticates with a signature, not a JWT.
import { createClient } from 'npm:@supabase/supabase-js@2'
import Stripe from 'npm:stripe@23'
import { handleStripeEvent, readConfig } from '../_shared/billing.js'

const cryptoProvider = Stripe.createSubtleCryptoProvider()

Deno.serve(async (req) => {
  const cfg = readConfig((k: string) => Deno.env.get(k))
  if ('error' in cfg || !cfg.webhookSecret) return new Response('billing not configured', { status: 503 })
  const stripe = new Stripe(cfg.secretKey)

  let event
  try {
    event = await stripe.webhooks.constructEventAsync(
      await req.text(), req.headers.get('stripe-signature') ?? '', cfg.webhookSecret, undefined, cryptoProvider)
  } catch {
    return new Response('bad signature', { status: 400 })
  }

  try {
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
    return Response.json(await handleStripeEvent(event, { stripe, db, cfg }))
  } catch (e) {
    // Non-2xx makes Stripe retry with backoff for up to three days.
    console.error('webhook failed', event.id, event.type, (e as Error).message)
    return new Response('retry', { status: 500 })
  }
})
