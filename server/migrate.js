// Brings a database up to date: db/bootstrap.sql, then each new file in db/migrations.
//   DATABASE_URL=postgres://... node server/migrate.js
//   --bootstrap   only the roles, schemas and accounts table (before restoring a backup)
//   --deploy      for Vercel builds: production only, and stop the deploy if there is no database
// All or nothing: a failure leaves the database as it was. Safe to run on every start.
import { readFileSync, readdirSync } from 'node:fs'
import pg from 'pg'

const env = process.env
const flags = new Set(process.argv.slice(2))
if (flags.has('--deploy') && env.VERCEL_ENV !== 'production') { console.log('Not a production deploy: database left alone.'); process.exit(0) }
// Prefer a direct connection where the host offers a pooled one too (Neon).
const url = env.DATABASE_URL_UNPOOLED || env.DATABASE_URL
if (!url) { console.error('DATABASE_URL is not set. On Vercel: Storage > Create Database > Neon, connect it to this project, then deploy again.'); process.exit(1) }

const dir = new URL('../db/', import.meta.url)
const c = new pg.Client({ connectionString: url, connectionTimeoutMillis: 20_000 })
try {
  await c.connect()
  await c.query('begin')
  await c.query("select pg_advisory_xact_lock(hashtext('pitchkit_migrate'))") // two deploys at once take turns
  // Self-hosted only: the limited role the API signs in with.
  if (env.API_DB_PASSWORD) {
    if (!(await c.query("select 1 from pg_roles where rolname = 'authenticator'")).rowCount) await c.query('create role authenticator')
    await c.query(`alter role authenticator login noinherit password ${pg.escapeLiteral(env.API_DB_PASSWORD)}`)
  }
  await c.query(readFileSync(new URL('bootstrap.sql', dir), 'utf8'))
  if (env.API_DB_PASSWORD) await c.query('grant anon, authenticated, service_role to authenticator')
  if (!flags.has('--bootstrap')) {
    // The name is from when only self-hosted installs kept this list.
    await c.query('create schema if not exists selfhost; create table if not exists selfhost.migrations (name text primary key, applied_at timestamptz not null default now())')
    const done = new Set((await c.query('select name from selfhost.migrations')).rows.map((r) => r.name))
    for (const name of readdirSync(new URL('migrations/', dir)).filter((f) => f.endsWith('.sql')).sort()) {
      if (done.has(name)) continue
      console.log(`applying ${name}`)
      await c.query(readFileSync(new URL(`migrations/${name}`, dir), 'utf8'))
      await c.query('insert into selfhost.migrations (name) values ($1)', [name])
    }
  }
  await c.query('commit')
  console.log(flags.has('--bootstrap') ? 'roles ready' : 'schema up to date')
} catch (e) {
  console.error(`Database not changed: ${e.message}${e.where ? ` (${e.where.split('\n')[0]})` : ''}`)
  process.exitCode = 1
} finally { await c.end().catch(() => {}) }
