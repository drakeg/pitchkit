import { test } from 'node:test'
import assert from 'node:assert/strict'
import { brandVars, contrast, LOGO_MAX, safeLogo, textOn } from './model.js'

test('button text stays readable on every color, hover included', () => {
  for (let r = 0; r < 256; r += 51) for (let g = 0; g < 256; g += 51) for (let b = 0; b < 256; b += 51) {
    const hex = `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`
    assert.ok(contrast(hex, textOn(hex)) >= 4.5, hex)
    const v = brandVars({ primary: hex })
    assert.ok(contrast(v['--accent-hover'], v['--on-accent']) >= 4.5, `${hex} hover`)
    assert.ok(contrast(v['--focus'], '#fbf9f4') >= 3, `${hex} focus`)
  }
})

test('no brand or bad colors keep the default look', () => {
  assert.deepEqual(brandVars(null), {})
  assert.deepEqual(brandVars({ primary: 'red;}', secondary: 'url(x)' }), {})
})

test('the stripe uses the secondary color, else the primary', () => {
  assert.equal(brandVars({ primary: '#112233', secondary: '#ffcc00' })['--brand-stripe'], '#ffcc00')
  assert.equal(brandVars({ primary: '#112233' })['--brand-stripe'], '#112233')
})

test('only small raster data URLs are used as logos', () => {
  const ok = 'data:image/png;base64,iVBORw0KGgo='
  assert.equal(safeLogo(ok), ok)
  for (const bad of [null, '', 'https://x.test/a.png', 'data:image/svg+xml;base64,PHN2Zz4=', 'javascript:alert(1)', `data:image/png;base64,${'A'.repeat(LOGO_MAX)}`]) assert.equal(safeLogo(bad), null)
})
