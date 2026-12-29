import { useEffect } from 'react'
import { useSettings } from '../starter'
import { contrastOnWhite } from '../starter/util'
import { safeLogo } from './model'
import { useSite } from './store'

// Shows the site's uploaded logo and main color on the starter's pages (sign-in, setup,
// admin). A color or logo set at /admin/settings wins; a color too light to read is skipped.
export function useSiteLook() {
  const brand = useSite()?.brand
  const { accent, logo_url: logoUrl } = useSettings().settings
  const logo = logoUrl ? null : safeLogo(brand?.logo)
  const color = !accent && /^#[0-9a-f]{6}$/.test(brand?.primary ?? '') && contrastOnWhite(brand.primary) >= 4.5 ? brand.primary : null
  useEffect(() => {
    if (!color) return
    const { style } = document.documentElement
    style.setProperty('--st-accent', color)
    return () => { if (style.getPropertyValue('--st-accent') === color) style.removeProperty('--st-accent') }
  }, [color])
  useEffect(() => {
    if (!logo) return
    const root = document.documentElement
    let live = true
    const img = new Image()
    img.onload = () => {
      if (!live) return
      root.style.setProperty('--site-logo', `url("${logo}")`)
      root.style.setProperty('--site-logo-width', `${Math.min(160, Math.round((32 * img.naturalWidth) / img.naturalHeight))}px`)
      root.dataset.siteLogo = ''
    }
    img.src = logo
    return () => { live = false; root.style.removeProperty('--site-logo'); delete root.dataset.siteLogo }
  }, [logo])
}
