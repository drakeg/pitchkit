import { useAuth } from '../starter'
import { supabase } from '../lib/supabase'

// undefined = still loading, null = signed out, object = session
export const useSession = () => useAuth().session

export function signOut() { return supabase?.auth.signOut() }
