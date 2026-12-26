// The builder's form, kept on this device: through sign-up (which can finish in another tab),
// between the business finder and the builder, and from one pitch to the next.
const KEY = 'pk_draft'

export function readDraft() {
  try { return JSON.parse(localStorage.getItem(KEY)) ?? {} } catch { return {} }
}
export function saveDraft(patch) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...readDraft(), ...patch })) } catch { /* storage blocked */ }
}
export function clearDraft() {
  try { localStorage.removeItem(KEY) } catch { /* storage blocked */ }
}
