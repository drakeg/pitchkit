import Shell from './auth/Shell'
import { RemovalForm, useSettings } from './starter'

export default function Privacy() {
  const { removal_days: days } = useSettings().settings
  return (
    <Shell>
      <h1>Remove your data</h1>
      <p className="lede">Enter your email and we'll delete your account, pitches, tracker and anything else stored under that address within {days} days. Shared pitch links stop working. Cancel a paid plan first; Stripe keeps its own payment records.</p>
      <div className="card auth-form"><RemovalForm /></div>
    </Shell>
  )
}
