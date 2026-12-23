import { useEffect, useState } from 'react'
import { loadPitch } from './store'
import { pitchAsText } from './generate'
import { CopyButton, PitchBody } from './PitchBody'
import PdfButton from './PdfButton'

export default function PitchView({ slug }) {
  const [state, setState] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let live = true
    loadPitch(slug)
      .then((d) => live && setState(d ? { status: 'ok', data: d } : { status: 'missing' }))
      .catch((e) => live && setState({ status: 'error', msg: e.message }))
    return () => { live = false }
  }, [slug, attempt])
  const load = () => { setState({ status: 'loading' }); setAttempt((n) => n + 1) }

  return (
    <main className="wrap app-page">
      <a href="/" className="brand no-print"><img src="/logo.svg" alt="" width="28" height="28" />PitchKit</a>
      {state.status === 'loading' && <p role="status">Loading pitch…</p>}
      {state.status === 'missing' && <p>This pitch link isn't valid. Check the address and try again.</p>}
      {state.status === 'error' && <p role="alert">{state.msg} <button className="btn btn-secondary" onClick={load}>Retry</button></p>}
      {state.status === 'ok' && (
        <>
          <PitchBody pitch={state.data.pitch} />
          <div className="actions no-print"><CopyButton text={pitchAsText(state.data.pitch)} />{state.data.pdf !== false && <PdfButton />}</div>
          <p className="small muted">Made with PitchKit · local sponsor pitches for small-college athletes</p>
        </>
      )}
    </main>
  )
}
