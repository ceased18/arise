// Health sync relay via ntfy.sh (free, no account). Messages are deleted after 12 hours.
// iPhone Shortcuts POST "ARISE-HEALTH date=YYYY-MM-DD steps=N weight=N" to the topic;
// the app polls it on open. The app posts its training plan and "DONE <date>" so the
// 6pm/9pm Shortcut can tell whether you still owe a workout.
import { State, addDays, today } from './store'
import { isTraining } from './game'

const BASE = 'https://ntfy.sh/'

export const newTopic = () => {
  const b = new Uint8Array(15); crypto.getRandomValues(b)
  return 'arise-' + Array.from(b, x => (x % 36).toString(36)).join('')
}

export interface HealthMsg { date: string; steps?: number; weight?: number; time: number }

export async function pollHealth(topic: string): Promise<HealthMsg[]> {
  const res = await fetch(`${BASE}${topic}/json?poll=1&since=12h`)
  if (!res.ok) throw new Error(`relay ${res.status}`)
  const out: HealthMsg[] = []
  for (const line of (await res.text()).split('\n')) {
    if (!line.trim()) continue
    let m: { message?: string; time: number }
    try { m = JSON.parse(line) } catch { continue }
    const text = m.message?.trim() ?? ''
    if (!text.startsWith('ARISE-HEALTH')) continue
    const kv = Object.fromEntries(text.split(/\s+/).slice(1).map(p => p.split('=')).filter(p => p.length === 2))
    // Shortcuts may format numbers with commas or a locale decimal comma
    const num = (v?: string) => { if (!v) return undefined; const n = parseFloat(v.replace(/,(?=\d{3}\b)/g, '').replace(',', '.')); return isNaN(n) ? undefined : n }
    const date = /^\d{4}-\d{2}-\d{2}$/.test(kv.date ?? '') ? kv.date : today()
    out.push({ date, steps: num(kv.steps), weight: num(kv.weight), time: m.time })
  }
  return out.sort((a, b) => a.time - b.time)
}

export const post = (topic: string, text: string) =>
  fetch(BASE + topic, { method: 'POST', body: text }).catch(() => {})

/** Training days for the next 7 days plus anything already done today. */
export function planText(s: State) {
  const t = today()
  const parts = Array.from({ length: 8 }, (_, i) => addDays(t, i)).map(d => `${isTraining(s, d) ? 'TRAIN' : 'REST'} ${d}`)
  if (s.sessions.some(x => x.date === t)) parts.push(`DONE ${t}`)
  return `ARISE-PLAN ${parts.join(' ')}`
}
