// The database side of the API. Every request runs in one transaction as the role it is
// entitled to, so grants and row-level security in db/migrations decide what it may do.
import pg from 'pg'

export class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code }
}

export function createDb(url, { max = 5 } = {}) {
  const pool = new pg.Pool({ connectionString: url, max, idleTimeoutMillis: 5_000, connectionTimeoutMillis: 10_000 })
  pool.on('error', () => {}) // an idle connection dropped; the next query opens another

  async function tx(fn) {
    const c = await pool.connect()
    let broken
    try {
      await c.query('begin')
      const out = await fn(c)
      await c.query('commit')
      return out
    } catch (e) {
      broken = await c.query('rollback').then(() => undefined, (x) => x)
      throw e
    } finally { c.release(broken) }
  }

  const as = ({ role, userId = null, ip = null }, fn) => tx(async (c) => {
    await c.query(`select set_config('role', $1, true), set_config('request.jwt.claim.sub', $2, true),
      set_config('request.headers', $3, true), set_config('statement_timeout', '20000', true)`,
    [role, userId ?? '', JSON.stringify({ 'x-forwarded-for': ip ?? 'unknown' })])
    return fn(c)
  })

  const known = new Map()
  async function returnsRows(name) {
    if (!known.has(name)) {
      const { rows } = await pool.query("select proretset from pg_proc where pronamespace = 'public'::regnamespace and proname = $1 and prokind = 'f'", [name])
      if (rows.length !== 1) throw new ApiError(404, 'not_found', 'No such function.')
      known.set(name, rows[0].proretset)
    }
    return known.get(name)
  }

  // Calls public.<name>. The names are checked here; the values are always parameters.
  async function rpc(who, name, args = {}) {
    const keys = Object.keys(args ?? {})
    if (![name, ...keys].every((k) => /^[a-z][a-z0-9_]{0,62}$/.test(k))) throw new ApiError(404, 'not_found', 'No such function.')
    const rows = await returnsRows(name)
    const values = keys.map((k) => (args[k] !== null && typeof args[k] === 'object' && !Array.isArray(args[k]) ? JSON.stringify(args[k]) : args[k]))
    const call = `public."${name}"(${keys.map((k, i) => `"${k}" => $${i + 1}`).join(', ')})`
    const sql = rows ? `select coalesce(jsonb_agg(to_jsonb(t)), '[]') as v from ${call} t` : `select to_jsonb(x) as v from (select ${call} as x) q`
    const v = (await as(who, (c) => c.query(sql, values))).rows[0].v
    return v === '' ? null : v // void
  }

  const service = (name, args) => rpc({ role: 'service_role' }, name, args)
  return {
    as, tx, rpc, service,
    query: async (sql, values) => (await pool.query(sql, values)).rows,
    // The { data, error } shape billing.js and discover.js expect.
    forJobs: { rpc: async (name, args) => { try { return { data: await service(name, args), error: null } } catch (e) { return { data: null, error: { code: e.code ?? e.message } } } } },
    close: () => pool.end(),
  }
}
