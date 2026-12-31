// Vercel entry point: vercel.json sends every /api/... request here.
import { setup } from '../server/setup.js'

let app
async function handle(req) {
  try { app ??= setup(process.env, { inlineInvites: true, max: 3 }) } catch (e) {
    console.error(e.message)
    return Response.json({ code: 'not_configured', status: 'error', database: 'unavailable', message: 'This site has no database yet.' }, { status: 503 })
  }
  return app.handle(req)
}
export { handle as DELETE, handle as GET, handle as PATCH, handle as POST }
