// Password hashing with Node's own scrypt (OWASP's settings), so there is no dependency to trust.
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const scrypt = promisify(scryptCb)
const N = 2 ** 16, r = 8, p = 2, LEN = 32
const derive = (password, salt, o) => scrypt(password.normalize('NFKC'), salt, LEN, { ...o, maxmem: 256 * o.N * o.r })

export async function hashPassword(password) {
  const salt = randomBytes(16)
  return `scrypt$${N}$${r}$${p}$${salt.toString('base64')}$${(await derive(password, salt, { N, r, p })).toString('base64')}`
}

const DUMMY = `scrypt$${N}$${r}$${p}$${Buffer.alloc(16).toString('base64')}$${Buffer.alloc(LEN).toString('base64')}`

// `legacy(hash)` checks a bcrypt hash: accounts from before Sprint 10, and passwords an
// operator set in SQL. Always does a hash's worth of work, so timing doesn't reveal accounts.
export async function verifyPassword(password, stored, legacy) {
  if (/^\$2[aby]\$/.test(stored ?? '')) return { ok: await legacy(stored), rehash: true }
  const known = /^scrypt\$/.test(stored ?? '')
  const [, n, rr, pp, salt, hash] = (known ? stored : DUMMY).split('$')
  const want = Buffer.from(hash, 'base64')
  const got = await derive(password, Buffer.from(salt, 'base64'), { N: +n, r: +rr, p: +pp })
  return { ok: timingSafeEqual(got, want) && known, rehash: +n < N }
}
