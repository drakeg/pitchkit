import { emailReminders } from './lib/config'

// PitchKit's settings for src/starter/. Copying in a newer starter never touches this file.
export const config = {
  name: 'PitchKit', // until an administrator sets one; the database treats this name as "no brand"
  appPath: '/tracker', // where people land after signing in
  signupIntro: `Your account keeps your pitches and prospect tracker${emailReminders ? ', and sends you follow-up reminders on day 4 and day 10' : ''}.`,
  storagePrefix: 'pk',
  removalDays: 7,
  license: { label: 'MIT License', url: 'https://github.com/drakeg/pitchkit/blob/main/LICENSE' },
  signupFields: [],
}
