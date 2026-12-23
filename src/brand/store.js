import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { LOGO_MAX, safeLogo } from './model'

const NONE = { brand: null, can_create_team: false }

// Signed-in user's department identity. Branding is decoration: any failure means none.
export function useMyBrand(session) {
  const [state, setState] = useState(NONE)
  const userId = session?.user.id
  useEffect(() => {
    if (!supabase || !userId) return
    let live = true
    const load = () => supabase.rpc('my_brand').then(({ data, error }) => { if (live) setState(error || !data ? NONE : data) })
    load()
    window.addEventListener('pk-brand', load)
    return () => { live = false; window.removeEventListener('pk-brand', load) }
  }, [userId])
  return userId ? state : NONE
}
export const brandChanged = () => window.dispatchEvent(new Event('pk-brand'))

// Shrinks any picture the browser can open to a small bitmap. Redrawing also drops
// metadata and turns SVG into plain pixels.
export async function readLogo(file) {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    try { await img.decode() } catch { throw new Error("That file isn't a picture this browser can open. Use a PNG or JPEG.") }
    const [w, h] = [img.naturalWidth || 480, img.naturalHeight || 160]
    for (const max of [1, 0.6, 0.35]) {
      const scale = Math.min(1, 480 / w, 160 / h) * max
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(w * scale)); canvas.height = Math.max(1, Math.round(h * scale))
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
      const data = canvas.toDataURL('image/png')
      if (data.length <= LOGO_MAX && safeLogo(data)) return data
    }
    throw new Error('That picture is too detailed to use as a logo. Try a simpler one.')
  } finally { URL.revokeObjectURL(url) }
}
