import { useAuth } from '../starter'
import { auth } from '../lib/api'

// undefined = still loading, null = signed out, object = session
export const useSession = () => useAuth().session

export const signOut = () => auth.signOut()
