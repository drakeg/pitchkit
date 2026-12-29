import { safeLogo } from './model'

// Department identity where there is one, PitchKit otherwise.
export function BrandMark({ brand }) {
  if (!brand?.name && !brand?.logo) return <><img src="/logo.svg" alt="" width="28" height="28" />PitchKit</>
  const logo = safeLogo(brand.logo)
  return <>{logo && <img className="brand-logo" src={logo} alt="" />}{brand.name || 'PitchKit'}</>
}

export function Footer() {
  return (
    <p className="small app-footer no-print">
      Developed by Mad Mallard Solutions · <a href="https://github.com/drakeg/pitchkit/blob/main/LICENSE">MIT License</a> · <a href="/privacy">Remove your data</a>
    </p>
  )
}
