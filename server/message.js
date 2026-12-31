// Pure helpers shared by the edge function and its Node tests.
export function reminderEmail({ day, business_name, pitch_slug, brand }, siteUrl) {
  const link = pitch_slug ? `${siteUrl}/p/${pitch_slug}` : null
  const subject = day === 4
    ? `Day 4: time to follow up with ${business_name}`
    : `Day 10: last check-in with ${business_name}`
  const nudge = day === 4
    ? `It's been four days since you sent your pitch to ${business_name}. A short, friendly follow-up now roughly doubles your reply odds. Stop by in person if you can.`
    : `It's been ten days since you pitched ${business_name}. Send one last note: offer a smaller starter package or ask who else you should talk to. Then mark it yes or no in your tracker.`
  const lines = [nudge, link && `Your pitch: ${link}`, `Update your tracker: ${siteUrl}/tracker`, '', brand ? `${brand} · PitchKit` : 'PitchKit · Mad Mallard Solutions']
  return { subject, text: lines.filter((l) => l !== null && l !== undefined && l !== false).join('\n') }
}

export function inviteEmail({ team, token }, siteUrl) {
  return {
    subject: `Join ${team} on PitchKit`,
    text: [`${team} has a PitchKit license that covers you: unlimited sponsor pitches, a prospect tracker and PDF export.`, '',
      `Accept your invite: ${siteUrl}/join/${token}`, '',
      'Sign in or create your account with this email address. If you were not expecting this, you can ignore it.'].join('\n'),
  }
}
