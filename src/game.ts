import { State, Macros, addDays, diffDays, parseISO, toISO, today as todayISO } from './store'

export interface Quest { key: string; label: string; xp: number; done: boolean; detail?: string }

/** Penalty for the nth miss in a row (1-based): doubles each time, capped at 8x. */
export const penaltyFor = (n: number, base: number) => { const k = Math.min(8, 2 ** Math.max(0, n - 1)); return { xp: 100 * k, money: base * k } }

export const XP = { workout: 50, weigh: 10, protein: 20, fiber: 10, steps: 20, calories: 20, allDone: 50, dungeon: 200, miss: -100 }

export const isTraining = (s: State, date: string) => {
  const { startDate, anchor, anchorOffset = 0 } = s.settings
  if (diffDays(startDate, date) < 0) return false
  const d = anchor && date >= anchor ? diffDays(anchor, date) + anchorOffset : diffDays(startDate, date)
  return d % 2 === 0
}
export const workedOut = (s: State, date: string) => s.sessions.some(x => x.date === date)

export function dayTotals(s: State, date: string): Macros {
  const t = { cal: 0, p: 0, c: 0, f: 0, fib: 0 }
  for (const e of s.food[date] ?? []) { t.cal += e.cal; t.p += e.p; t.c += e.c; t.f += e.f; t.fib += e.fib }
  return t
}

export function quests(s: State, date: string): Quest[] {
  const t = dayTotals(s, date)
  const st = s.settings
  const steps = s.steps[date] ?? 0
  const ate = (s.food[date]?.length ?? 0) > 0
  const q: Quest[] = []
  if (isTraining(s, date)) q.push({ key: 'workout', label: 'Complete workout', xp: XP.workout, done: workedOut(s, date) })
  q.push({ key: 'weigh', label: 'Weigh in', xp: XP.weigh, done: s.weights[date] != null })
  q.push({ key: 'protein', label: `Protein ${st.protein}g`, xp: XP.protein, done: t.p >= st.protein, detail: `${Math.round(t.p)}/${st.protein}` })
  q.push({ key: 'fiber', label: `Fiber ${st.fiber}g`, xp: XP.fiber, done: t.fib >= st.fiber, detail: `${Math.round(t.fib)}/${st.fiber}` })
  q.push({ key: 'steps', label: `${st.steps.toLocaleString()} steps`, xp: XP.steps, done: steps >= st.steps, detail: `${steps.toLocaleString()}` })
  q.push({ key: 'calories', label: `Under ${st.cal} kcal`, xp: XP.calories, done: ate && t.cal <= st.cal, detail: `${Math.round(t.cal)}/${st.cal}` })
  return q
}

/** Monday of the week containing `date`. */
export const weekStart = (date: string) => { const d = parseISO(date); const dow = (d.getDay() + 6) % 7; d.setDate(d.getDate() - dow); return toISO(d) }

export const e1rm = (w: number, r: number) => (w > 0 && r > 0 ? w * (1 + r / 30) : 0)

/** Count PRs across history: each time an exercise's best estimated 1RM goes up (after its first session). */
export function prHistory(s: State) {
  const best: Record<string, number> = {}
  let count = 0
  for (const sess of [...s.sessions].sort((a, b) => a.startedAt - b.startedAt)) {
    for (const ex of sess.exercises) {
      const k = ex.name.trim().toLowerCase()
      const top = Math.max(0, ...ex.sets.map(x => e1rm(parseFloat(x.weight), parseFloat(x.reps))))
      if (!top) continue
      if (best[k] != null && top > best[k]) count++
      best[k] = Math.max(best[k] ?? 0, top)
    }
  }
  return { best, count }
}

export function levelFor(xp: number) {
  let level = 1, need = 100, floor = 0
  while (xp >= floor + need) { floor += need; level++; need += 50 }
  return { level, into: xp - floor, need }
}

const RANKS = [
  { min: 1, rank: 'E', title: 'Awakened Novice' },
  { min: 5, rank: 'D', title: 'Iron Initiate' },
  { min: 10, rank: 'C', title: 'Steel Vanguard' },
  { min: 18, rank: 'B', title: 'Gate Breaker' },
  { min: 28, rank: 'A', title: 'Warlord' },
  { min: 40, rank: 'S', title: 'Apex' },
]
export const rankFor = (level: number) => [...RANKS].reverse().find(r => level >= r.min)!

export function evaluate(s: State, now = todayISO()) {
  let xp = 0, debt = 0
  const misses: string[] = [], shielded: string[] = [], shieldWeeks = new Set<string>()
  let run = 0 // misses in a row with no workout in between
  const perfectByWeek: Record<string, number> = {}
  let protFib = 0, stepDays = 0

  const start = s.settings.startDate
  const span = diffDays(start, now)
  for (let i = 0; i <= span; i++) {
    const d = addDays(start, i)
    const qs = quests(s, d)
    for (const q of qs) if (q.done) xp += q.xp
    const all = qs.every(q => q.done)
    if (all) { xp += XP.allDone; perfectByWeek[weekStart(d)] = (perfectByWeek[weekStart(d)] ?? 0) + 1 }
    if (qs.find(q => q.key === 'protein')?.done && qs.find(q => q.key === 'fiber')?.done) protFib++
    if (qs.find(q => q.key === 'steps')?.done) stepDays++
    if (workedOut(s, d)) run = 0
    if (d < now && isTraining(s, d) && !workedOut(s, d)) {
      const wk = weekStart(d)
      if (!shieldWeeks.has(wk)) { shieldWeeks.add(wk); shielded.push(d) }
      else { run++; const p = penaltyFor(run, s.settings.penalty); xp -= p.xp; debt += p.money; misses.push(d) }
    }
  }
  // Weekly dungeon: 5 of 7 perfect days in a finished week
  let dungeonsCleared = 0
  for (const [wk, n] of Object.entries(perfectByWeek)) if (addDays(wk, 6) < now && n >= 5) { dungeonsCleared++; xp += XP.dungeon }

  const thisWeek = weekStart(now)
  const lastMiss = misses[misses.length - 1]
  const penaltyZone = lastMiss != null && !s.sessions.some(x => x.date > lastMiss)

  // Workout streak: consecutive training days done (or shielded), counting back from the latest one that's due
  let streak = 0
  for (let d = isTraining(s, now) && !workedOut(s, now) ? addDays(now, -1) : now; d >= start; d = addDays(d, -1)) {
    if (!isTraining(s, d)) continue
    if (workedOut(s, d) || shielded.includes(d)) streak++
    else break
  }

  // What failing the next training day would cost
  const shieldAvailable = !shieldWeeks.has(thisWeek)
  const nextPenalty = shieldAvailable ? null : penaltyFor((penaltyZone ? run : 0) + 1, s.settings.penalty)
  const prs = prHistory(s)
  xp = Math.max(0, xp)
  const lvl = levelFor(xp)
  return {
    xp, ...lvl, ...rankFor(lvl.level), ...(penaltyZone && run >= 3 ? { title: 'Fallen' } : {}),
    debt, owed: Math.max(0, debt - s.debtPaid), misses, shielded,
    shieldAvailable, nextPenalty, missRun: penaltyZone ? run : 0,
    penaltyZone, lastMiss, streak, dungeonsCleared,
    weekPerfect: perfectByWeek[thisWeek] ?? 0,
    stats: {
      STR: 10 + prs.count,
      VIT: 10 + s.sessions.length,
      AGI: 10 + stepDays,
      INT: 10 + protFib,
    },
  }
}

/** 7-day trailing average of logged weights, one point per logged day. */
export function weightSeries(s: State) {
  const days = Object.keys(s.weights).sort()
  return days.map(d => {
    const win = days.filter(x => x <= d && diffDays(x, d) < 7)
    const avg = win.reduce((a, x) => a + s.weights[x], 0) / win.length
    return { date: d, w: s.weights[d], avg }
  })
}

/** Projected goal date from the slope of the 7-day average over the last 21 days. */
export function projectGoal(s: State) {
  const ser = weightSeries(s)
  if (ser.length < 5) return null
  const last = ser[ser.length - 1]
  const pts = ser.filter(p => diffDays(p.date, last.date) <= 21)
  const x0 = pts[0].date
  const xs = pts.map(p => diffDays(x0, p.date)), ys = pts.map(p => p.avg)
  const n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n
  let num = 0, den = 0
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2 }
  if (!den) return null
  const slope = num / den // lbs per day
  if (slope >= 0) return { perWeek: slope * 7, date: null }
  const daysLeft = (last.avg - s.settings.goalWeight) / -slope
  return { perWeek: slope * 7, date: addDays(last.date, Math.ceil(daysLeft)) }
}
