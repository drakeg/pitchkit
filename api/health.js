// Health check for the Vercel deployment (/healthz). Self-hosted installs answer
// the same path from nginx. Only the public URL and publishable key are used.
export async function GET() {
  const url = process.env.VITE_SUPABASE_URL
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
  let ok = false
  try {
    const res = await fetch(`${url}/rest/v1/rpc/health`, { headers: { apikey: key }, signal: AbortSignal.timeout(5000) })
    ok = res.ok && (await res.json())?.status === 'ok'
  } catch { /* unreachable, paused or not configured */ }
  return Response.json(ok ? { status: 'ok', database: 'ok' } : { status: 'error', database: 'unavailable' },
    { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } })
}
