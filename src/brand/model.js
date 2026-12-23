// Pure color helpers: whatever a department picks, text stays readable.
const HEX = /^#[0-9a-f]{6}$/i
const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

export function luminance(hex) {
  const [r, g, b] = channels(hex).map((c) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}
// One of the two always reaches 4.5:1.
export const textOn = (hex) => contrast(hex, '#ffffff') >= contrast(hex, '#000000') ? '#ffffff' : '#000000'
const darken = (hex, by) => `#${channels(hex).map((c) => Math.round(c * (1 - by)).toString(16).padStart(2, '0')).join('')}`

const PAGE_BG = '#fbf9f4'
const TEXT = '#17241c'

// CSS custom properties for a brand. Missing or invalid colors fall back to the defaults.
export function brandVars(brand) {
  const vars = {}
  if (HEX.test(brand?.primary ?? '')) {
    const p = brand.primary
    const hover = darken(p, 0.12)
    // The hover shade keeps the button's text color, so skip it if that would hurt contrast.
    const on = textOn(p)
    Object.assign(vars, { '--accent': p, '--on-accent': on, '--accent-hover': contrast(hover, on) >= 4.5 ? hover : p,
      '--focus': contrast(p, PAGE_BG) >= 3 ? p : TEXT })
  }
  if (HEX.test(brand?.secondary ?? '')) vars['--brand-stripe'] = brand.secondary
  else if (vars['--accent']) vars['--brand-stripe'] = vars['--accent']
  return vars
}

// Only small raster data URLs, the same rule the database enforces.
export const LOGO_MAX = 150000
export const safeLogo = (logo) => typeof logo === 'string' && logo.length <= LOGO_MAX
  && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(logo) ? logo : null
