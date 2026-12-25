import { supabase } from '../lib/supabase'

const MESSAGES = {
  P0401: 'Sign in to accept this invite.',
  P0402: "This team's license isn't active. Ask your athletic department.",
  P0403: 'This invite was sent to a different email address. Sign in with that address to join.',
  P0404: "This invite isn't valid anymore. Ask your athletic department for a new one.",
  P0409: 'You are already on another team. Leave it first, then open this invite again.',
  42501: 'An active Team License is required to do that.',
}

async function rpc(name, args, fallback) {
  if (!supabase) throw new Error('Accounts are not configured on this site.')
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw new Error(MESSAGES[error.code] ?? fallback)
  return data
}

export const teamOverview = () => rpc('team_overview', {}, 'Could not load your roster. Please try again.')
export const inviteAthletes = (emails) => rpc('invite_athletes', { p_emails: emails }, 'Could not add those athletes. Invite up to 500 at a time and 1,000 in total.')
export const emailInvitesTo = (ids) => rpc('email_invites', { p_ids: ids }, 'Could not email those invites. Please try again.')
export const removeMember = (id) => rpc('remove_team_member', { p_id: id }, 'Could not remove that athlete. Please try again.')
export const renameTeam = (name) => rpc('rename_team', { p_name: name }, 'Could not rename the team. Please try again.')
export const createTeam = (name) => rpc('create_team', { p_name: name }, 'Could not create the team. Please try again.')
export const setBranding = (b) => rpc('set_team_branding',
  { p_school_name: b.name, p_logo: b.logo, p_primary: b.primary, p_secondary: b.secondary },
  'Could not save your branding. Please try again.')
export const inviteInfo = (token) => rpc('invite_info', { p_token: token }, 'Could not load this invite. Please try again.')
export const acceptInvite = (token) => rpc('accept_invite', { p_token: token }, 'Could not accept this invite. Please try again.')
