import { StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/archivo/700.css'
import '@fontsource/archivo/800.css'
import '@fontsource/inter/400.css'
import '@fontsource/inter/600.css'
import { AuthProvider } from './starter'
import Routes from './routes.jsx'
import './index.css' // after the starter's styles, so PitchKit's win

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthProvider><Suspense fallback={null}><Routes /></Suspense></AuthProvider>
  </StrictMode>,
)
