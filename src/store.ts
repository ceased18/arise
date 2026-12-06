import { useEffect, useState } from 'react'

export type RIR = 'F' | '0' | '1' | '2' | '3' | ''
export interface SetEntry { weight: string; reps: string; rir: RIR }
export interface ExLog { name: string; sets: SetEntry[] }
export interface Session { id: string; date: string; startedAt: number; finishedAt?: number; exercises: ExLog[] }

export interface Macros { cal: number; p: number; c: number; f: number; fib: number }
/** A saved food. `per` says what the macros are for: one serving, or 100 g. */
export interface Food extends Macros { id: string; name: string; per: 'serving' | '100g' }
export interface FoodEntry extends Macros { id: string; name: string; label: string; at?: number }
export interface LogLine { at: number; title: string; body?: string; tone?: 'red' | 'gold' }

export interface Settings {
  name: string
  startDate: string // first training day; training is every other day from here
  startWeight: number
  goalWeight: number
  weeklyLoss: number
  cal: number
  protein: number
  fiber: number
  steps: number
  penalty: number
  /** From this date on, training days follow anchor (+1 day if anchorOffset). Earlier days keep startDate's pattern. */
  anchor?: string
  anchorOffset?: 0 | 1
  sound: boolean
  relay: string // ntfy.sh topic for Health sync; '' = off
  claudeUrl: string // your ARISE Claude Project link
}

export interface State {
  v: 1
  settings: Settings
  routine: string[]
  sessions: Session[]
  active: Session | null
  weights: Record<string, number>
  steps: Record<string, number>
  food: Record<string, FoodEntry[]>
  foods: Food[]
  debtPaid: number
  seenLevel: number
  log: LogLine[]
  reportSeen: string // Monday of the last week whose report was shown
  migrated: number
  planPosted: number
}

// ---------- dates (local time, YYYY-MM-DD) ----------
export const toISO = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const parseISO = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const today = () => toISO(new Date())
export const addDays = (iso: string, n: number) => { const d = parseISO(iso); d.setDate(d.getDate() + n); return toISO(d) }
export const diffDays = (a: string, b: string) => Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 864e5)
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36)

export const DEFAULT_ROUTINE = [
  'Wide grip lat pulldown',
  'Lat pullover',
  'Machine row',
  'Kelso shrug',
  'Shoulder press machine',
  'Y raise',
  'Lateral raise',
  'Low to high cable fly',
  'Seated cable fly',
  'Tricep pushdown',
  'Overhead tricep extension',
  'Single arm DB preacher curl',
  'Incline machine curl',
  'Hip thrust machine',
  'Barbell glute ham developer',
  'Ab crunch machine',
]

// Rough label values. Edit them in More > Staples to match your packages.
const DEFAULT_FOODS: Food[] = [
  { id: 'shake', name: 'Protein shake', per: 'serving', cal: 160, p: 30, c: 4, f: 2, fib: 1 },
  { id: 'oikos', name: 'Oikos Pro 15g', per: 'serving', cal: 90, p: 15, c: 6, f: 0, fib: 0 },
  { id: 'david', name: 'David bar', per: 'serving', cal: 150, p: 28, c: 11, f: 2, fib: 4 },
  { id: 'thighs', name: 'Chicken thighs', per: '100g', cal: 177, p: 24, c: 0, f: 8, fib: 0 },
  { id: 'shrimp', name: 'Shrimp', per: '100g', cal: 99, p: 24, c: 0, f: 0.3, fib: 0 },
  { id: 'beef', name: 'Ground beef 90/10', per: '100g', cal: 217, p: 26, c: 0, f: 12, fib: 0 },
  { id: 'rice', name: 'White rice (cooked)', per: '100g', cal: 130, p: 2.7, c: 28, f: 0.3, fib: 0.4 },
]

export const initialState = (): State => ({
  v: 1,
  settings: {
    name: 'Ishrak Hossain',
    startDate: today(),
    startWeight: 162,
    goalWeight: 145,
    weeklyLoss: 1.5,
    cal: 1680,
    protein: 160,
    fiber: 30,
    steps: 10000,
    penalty: 10,
    sound: true,
    relay: '',
    claudeUrl: '',
    anchor: '2026-12-04',
    anchorOffset: 0,
  },
  routine: DEFAULT_ROUTINE,
  sessions: [],
  active: null,
  weights: {},
  steps: {},
  food: {},
  foods: DEFAULT_FOODS,
  debtPaid: 0,
  seenLevel: 1,
  log: [],
  reportSeen: '',
  migrated: 1,
  planPosted: 0,
})

const KEY = 'arise-state-v1'

export function load(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return migrate({ ...initialState(), migrated: 0, ...JSON.parse(raw) })
  } catch { /* fall through */ }
  return initialState()
}

/** One-time fixes for data saved by older versions. */
function migrate(s: State): State {
  const st = { ...initialState().settings, ...s.settings }
  if ((s.migrated ?? 0) < 1) {
    if (st.name === 'Player') st.name = 'Ishrak Hossain'
    if (st.cal === 2000) st.cal = 1680
    if (st.weeklyLoss === 1) st.weeklyLoss = 1.5
    // Last workout was 2026-12-04, so training runs every other day from then.
    if (!s.sessions.length) { st.anchor = '2026-12-04'; st.anchorOffset = 0 }
  }
  return { ...s, settings: st, migrated: 1 }
}

export function useStore() {
  const [state, setState] = useState<State>(load)
  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(state)) }, [state])
  const update = (fn: (s: State) => State) => setState(prev => fn(prev))
  return [state, update, setState] as const
}

export const isSetFilled = (s: SetEntry) => s.weight.trim() !== '' || s.reps.trim() !== ''

/** Most recent finished session's sets for an exercise (matched by name, case-insensitive). */
export function lastSetsFor(state: State, name: string, beforeId?: string): SetEntry[] | null {
  const key = name.trim().toLowerCase()
  const done = state.sessions.filter(s => s.id !== beforeId).sort((a, b) => b.startedAt - a.startedAt)
  for (const s of done) {
    const ex = s.exercises.find(e => e.name.trim().toLowerCase() === key)
    const sets = ex?.sets.filter(isSetFilled)
    if (sets && sets.length) return sets
  }
  return null
}
