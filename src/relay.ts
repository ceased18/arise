// Health sync relay via ntfy.sh (free, no account). Messages are deleted after 12 hours.
// iPhone Shortcuts POST "ARISE-HEALTH date=YYYY-MM-DD steps=N weight=N" to the topic;
// the app polls it on open. The app posts its training plan and "DONE <date>" so the
// 6pm/9pm Shortcut can tell whether you still owe a workout.
import { State, addDays, today } from './store'
import { isTraining, workedOut, evaluate } from './game'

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

/** Notification text for each alert slot (date-hour) today and tomorrow. The ARISE Check
 *  Shortcut runs at 06:00, 18:00 and 21:00 and shows the newest matching line. NONE = stay quiet. */
export function planText(s: State) {
  const ev = evaluate(s)
  const t = today()
  const parts: string[] = []
  for (const d of [t, addDays(t, 1)]) {
    const done = workedOut(s, d)
    const zone = ev.penaltyZone && d === t
    const p = ev.nextPenalty
    const stake = p ? `-${p.xp} XP and $${p.money} debt` : 'your weekly Shield'
    let am = 'NONE', pm = 'NONE', late = 'NONE'
    if (!done && zone && isTraining(s, d)) {
      am = `[PENALTY QUEST] You are in the Penalty Zone and today is a training day. Clear the dungeon to escape. Fail again: ${stake}.`
      pm = `[WARNING] Penalty Quest incomplete. 6 hours remain. Fail again: ${stake}.`
      late = `[FINAL WARNING] 3 hours remain. Another miss doubles the penalty: ${stake}.`
    } else if (!done && zone) {
      am = `[PENALTY QUEST] You failed your last Daily Quest. A make-up session today gets you out of the Penalty Zone.`
      pm = `[PENALTY ZONE] Still active. A make-up session tonight clears it. Next missed training day: ${stake}.`
    } else if (!done && isTraining(s, d)) {
      am = `[DAILY QUEST ARRIVED] Strength Training: clear today's dungeon (${s.routine.length} exercises). Failure will result in a penalty: ${stake}.`
      pm = `[WARNING] Daily Quest incomplete. 6 hours remain. At stake: ${stake}.`
      late = `[FINAL WARNING] 3 hours remain. Fail and enter the Penalty Zone: ${stake}.`
    }
    parts.push(`MSG ${d}-06 ${am}`, `MSG ${d}-18 ${pm}`, `MSG ${d}-21 ${late}`)
    parts.push(`${isTraining(s, d) ? 'TRAIN' : 'REST'} ${d}`)
    if (done) parts.push(`DONE ${d}`)
  }
  return `ARISE-PLAN | ${parts.join(' | ')} |`
}
