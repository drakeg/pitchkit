// Calls the database's service-role functions through PostgREST, for the mailer and functions services.
import { createHmac } from 'node:crypto'

const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url')

export function createRpc({ url, secret }) {
  const token = () => { // valid for one minute
    const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ role: 'service_role', exp: Math.floor(Date.now() / 1000) + 60 })}`
    return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`
  }
  return async (name, args = {}) => {
    const res = await fetch(`${url}/rpc/${name}`, {
      method: 'POST', signal: AbortSignal.timeout(30_000), body: JSON.stringify(args),
      headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
    })
    if (!res.ok) throw new Error(`${name} answered ${res.status}`)
    const text = await res.text()
    return text ? JSON.parse(text) : null
  }
}
