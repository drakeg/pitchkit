// A password from before our own sign-in still works, and is re-hashed on first use.
import assert from 'node:assert/strict'
import { createAuth } from '../../server/auth.js'
import { createDb } from '../../server/db.js'

const db = createDb(process.env.DATABASE_URL)
const { actions } = createAuth({ db, site: 'https://pk.test' })
const hash = async () => (await db.query("select encrypted_password as h from auth.users where email = 'ann@up.test'"))[0].h
const signin = (password) => actions.signin({ email: 'Ann@up.test', password }, { ip: '1' })
await assert.rejects(signin('wrong-password'), { code: 'invalid_login' })
assert.match(await hash(), /^\$2a\$/)
assert.equal((await signin('old-password')).body.user.email, 'ann@up.test')
assert.match(await hash(), /^scrypt\$/)
assert.equal((await signin('old-password')).body.user.email, 'ann@up.test')
const made = await actions.signup({ email: 'new@up.test', password: 'long-enough' }, { ip: '1' }) // the old table has no default id
assert.ok(made.cookie)
await db.close()
