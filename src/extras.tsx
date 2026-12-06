import { useEffect, useRef, useState } from 'react'
import Model, { IExerciseData, Muscle } from 'react-body-highlighter'
import { State, today, addDays, diffDays } from './store'
import { quests, isTraining, workedOut, weekStart, e1rm, dayTotals, evaluate } from './game'
import { allPhotos, putPhoto, deletePhoto, Photo } from './db'
import { squareCrop, shrink } from './image'

// ---------------- rank colors ----------------
export const RANK_COLORS: Record<string, [number, number, number]> = {
  E: [140, 160, 190], D: [80, 220, 150], C: [92, 200, 255], B: [170, 110, 255], A: [255, 80, 100], S: [255, 200, 70],
}

// ---------------- AVATAR CARD ----------------
export function AvatarCard({ s, ev }: { s: State; ev: ReturnType<typeof evaluate> }) {
  const [avatar, setAvatar] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { allPhotos().then(ps => setAvatar(ps.find(p => p.id === 'avatar')?.data ?? null)) }, [])
  const rgb = RANK_COLORS[ev.rank].join(',')
  const tier = 'EDCBAS'.indexOf(ev.rank) // 0..5 -> more glow layers

  const pick = async (file: File) => {
    setBusy(true)
    try {
      const data = await squareCrop(file)
      await putPhoto({ id: 'avatar', date: today(), kind: 'avatar', data })
      setAvatar(data)
    } finally { setBusy(false) }
  }

  return (
    <div className="avatar-card" style={{ ['--rk' as string]: rgb }}>
      <div className={`avatar tier${tier}`} style={{ ['--aura' as string]: String(0.65 + tier * 0.07) }} onClick={() => input.current?.click()}>
        <span className="aura" /><span className="aura flame" />
        {avatar ? <img src={avatar} alt="Player avatar" /> : <div className="avatar-empty">{busy ? 'LOADING…' : '+ Upload a photo of yourself'}</div>}
        {Array.from({ length: tier + 1 }, (_, i) => <span key={i} className="ring" style={{ animationDelay: `${i * 0.6}s` }} />)}
        <div className="avatar-rank">{ev.rank}</div>
      </div>
      <input ref={input} type="file" accept="image/*" hidden onChange={e => e.target.files?.[0] && pick(e.target.files[0])} />
      <div className="avatar-meta">
        <div className="muted small">PLAYER</div>
        <div className="big">{s.settings.name}</div>
        <div className="small" style={{ color: `rgb(${rgb})` }}>{ev.title}</div>
        <div className="mono small muted mt">LV. {ev.level} · {ev.xp.toLocaleString()} XP</div>
        {avatar && <button className="btn small mt" onClick={() => input.current?.click()}>{busy ? 'Saving…' : 'New photo'}</button>}
      </div>
    </div>
  )
}

// ---------------- MUSCLE MAP ----------------
const MUSCLE_RULES: [RegExp, Muscle[]][] = [
  [/pull ?down|pull-?up|\bchin/i, ['upper-back', 'biceps']],
  [/pullover/i, ['upper-back']],
  [/row/i, ['upper-back', 'back-deltoids', 'biceps']],
  [/shrug|kelso/i, ['trapezius']],
  [/shoulder press|overhead press|ohp|military/i, ['front-deltoids', 'triceps']],
  [/y raise|rear|face pull|reverse fly/i, ['back-deltoids', 'trapezius']],
  [/lateral|side raise/i, ['front-deltoids', 'back-deltoids']],
  [/fly|bench|chest|push ?up|dip/i, ['chest', 'front-deltoids']],
  [/tricep|pushdown|extension|skull/i, ['triceps']],
  [/curl/i, ['biceps', 'forearm']],
  [/hip thrust|glute bridge|kickback/i, ['gluteal', 'hamstring']],
  [/glute ham|ghd|ham|rdl|deadlift/i, ['hamstring', 'gluteal', 'lower-back']],
  [/squat|leg press|lunge|leg ext/i, ['quadriceps', 'gluteal']],
  [/calf/i, ['calves']],
  [/crunch|ab |abs|plank|leg raise/i, ['abs', 'obliques']],
]
export const musclesFor = (name: string): Muscle[] => {
  const n = name.toLowerCase()
  if (/glute ham/.test(n)) return ['hamstring', 'gluteal', 'lower-back']
  for (const [re, m] of MUSCLE_RULES) if (re.test(n)) return m
  return []
}
const SHADES = ['#1d4d8a', '#2b74c9', '#3fa2ff', '#7fd4ff']
const TRACKED: Muscle[] = ['chest', 'upper-back', 'trapezius', 'front-deltoids', 'back-deltoids', 'biceps', 'triceps', 'abs', 'gluteal', 'hamstring', 'quadriceps', 'calves']

export function MuscleMap({ s }: { s: State }) {
  const from = addDays(today(), -6)
  const sets: Partial<Record<Muscle, number>> = {}
  for (const sess of s.sessions) if (sess.date >= from)
    for (const ex of sess.exercises) for (const m of musclesFor(ex.name)) sets[m] = (sets[m] ?? 0) + ex.sets.length
  const data: IExerciseData[] = Object.entries(sets).map(([m, n]) => ({
    name: m, muscles: [m as Muscle], frequency: Math.min(4, Math.ceil((n as number) / 3)),
  }))
  // Only nag about muscles your exercises have ever hit
  const everTrained = new Set(s.sessions.flatMap(x => x.exercises.flatMap(e => musclesFor(e.name))))
  const neglected = TRACKED.filter(m => everTrained.has(m) && !sets[m])
  return (
    <div className="window">
      <div className="win-title">[ MUSCLE MAP · 7 DAYS ]</div>
      <div className="bodies">
        <Model data={data} highlightedColors={SHADES} bodyColor="#1a2233" style={{ width: '48%' }} />
        <Model data={data} type="posterior" highlightedColors={SHADES} bodyColor="#1a2233" style={{ width: '48%' }} />
      </div>
      {s.sessions.length > 0 && neglected.length > 0 && (
        <div className="small red-text mt">[WARNING] No sets in 7 days: {neglected.map(m => m.replace('-', ' ')).join(', ')}</div>
      )}
      {!s.sessions.length && <div className="muted small">Finish a session and the muscles you trained light up.</div>}
    </div>
  )
}

// ---------------- STRENGTH CHARTS ----------------
export function StrengthCharts({ s }: { s: State }) {
  const [open, setOpen] = useState<string | null>(null)
  const byEx: Record<string, { date: string; v: number; best: string }[]> = {}
  for (const sess of [...s.sessions].sort((a, b) => a.startedAt - b.startedAt))
    for (const ex of sess.exercises) {
      let top = 0, best = ''
      for (const x of ex.sets) { const v = e1rm(parseFloat(x.weight), parseFloat(x.reps)); if (v > top) { top = v; best = `${x.weight}×${x.reps}` } }
      if (top) (byEx[ex.name] ??= []).push({ date: sess.date, v: top, best })
    }
  const names = Object.keys(byEx)
  if (!names.length) return null
  return (
    <div className="window">
      <div className="win-title">[ STRENGTH ]</div>
      <div className="muted small">Estimated 1-rep max per session. Tap an exercise.</div>
      {names.map(n => {
        const pts = byEx[n], last = pts[pts.length - 1], first = pts[0]
        const ch = last.v - first.v
        return (
          <div key={n} className="str-row" onClick={() => setOpen(open === n ? null : n)}>
            <div className="row between">
              <span className="grow">{n}</span>
              <Spark pts={pts.map(p => p.v)} />
              <span className={`mono small ${ch > 0 ? 'glow' : 'muted'}`}>{ch > 0 ? '+' : ''}{Math.round(ch)}</span>
            </div>
            {open === n && (
              <div className="mt">
                <LineChart pts={pts.map(p => ({ x: p.date, y: p.v }))} />
                <div className="muted small mono">best set last time {last.best} · e1RM {Math.round(last.v)}</div>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

function Spark({ pts }: { pts: number[] }) {
  if (pts.length < 2) return <svg width="70" height="20" />
  const lo = Math.min(...pts), hi = Math.max(...pts) || 1
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${(i / (pts.length - 1)) * 68 + 1},${19 - ((v - lo) / (hi - lo || 1)) * 18}`).join(' ')
  return <svg width="70" height="20" className="spark"><path d={d} /></svg>
}

export function LineChart({ pts }: { pts: { x: string; y: number }[] }) {
  if (pts.length < 2) return <div className="muted small">Needs 2+ sessions to chart.</div>
  const W = 320, H = 120, P = 28
  const lo = Math.min(...pts.map(p => p.y)) * 0.97, hi = Math.max(...pts.map(p => p.y)) * 1.03
  const span = Math.max(1, diffDays(pts[0].x, pts[pts.length - 1].x))
  const X = (x: string) => P + (diffDays(pts[0].x, x) / span) * (W - P - 6)
  const Y = (y: number) => 6 + (1 - (y - lo) / (hi - lo || 1)) * (H - 20)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart">
      {[lo, hi].map(v => <g key={v}><line x1={P} x2={W} y1={Y(v)} y2={Y(v)} className="grid" /><text x={0} y={Y(v) + 4} className="axis">{Math.round(v)}</text></g>)}
      <path className="avg" d={pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x)},${Y(p.y)}`).join(' ')} />
      {pts.map((p, i) => <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={3} className="dot" />)}
    </svg>
  )
}

// ---------------- SYSTEM LOG ----------------
export function SystemLog({ s }: { s: State }) {
  const lines = s.log.slice(-12).reverse()
  const t = (at: number) => { const d = new Date(at); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
  return (
    <div className="window">
      <div className="win-title">[ SYSTEM LOG ]</div>
      {!lines.length && <div className="muted small mono">&gt; System online. Awaiting player activity…</div>}
      <div className="syslog mono">
        {lines.map((l, i) => (
          <div key={i} className={l.tone ?? ''}>
            <span className="muted">[{new Date(l.at).toDateString() === new Date().toDateString() ? t(l.at) : `${new Date(l.at).getMonth() + 1}/${new Date(l.at).getDate()}`}]</span> {l.title.replace(/[[\]]/g, '')}{l.body ? `: ${l.body}` : ''}
          </div>
        ))}
      </div>
    </div>
  )
}

// ---------------- CALENDAR HEATMAP ----------------
export function Heatmap({ s }: { s: State }) {
  const [offset, setOffset] = useState(0)
  const now = new Date()
  const first = new Date(now.getFullYear(), now.getMonth() + offset, 1)
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const pad = (first.getDay() + 6) % 7
  const t = today()
  const iso = (n: number) => `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}-${String(n).padStart(2, '0')}`
  return (
    <div className="window">
      <div className="row between">
        <button className="icon" onClick={() => setOffset(o => o - 1)}>‹</button>
        <div className="win-title" style={{ margin: 0 }}>[ {first.toLocaleString('en', { month: 'long' }).toUpperCase()} {first.getFullYear()} ]</div>
        <button className="icon" onClick={() => setOffset(o => Math.min(0, o + 1))}>›</button>
      </div>
      <div className="cal">
        {'MTWTFSS'.split('').map((d, i) => <span key={i} className="muted small">{d}</span>)}
        {Array.from({ length: pad }, (_, i) => <span key={`p${i}`} />)}
        {Array.from({ length: days }, (_, i) => {
          const d = iso(i + 1)
          const active = d >= s.settings.startDate && d <= t
          const qs = active ? quests(s, d) : []
          const frac = qs.length ? qs.filter(q => q.done).length / qs.length : 0
          const missed = active && d < t && isTraining(s, d) && !workedOut(s, d)
          return (
            <span key={d} className={`cell ${d === t ? 'today' : ''} ${missed ? 'miss' : ''} ${isTraining(s, d) ? 'train' : ''}`}
              style={active && !missed ? { background: `rgba(63,162,255,${0.08 + frac * 0.8})`, boxShadow: frac === 1 ? '0 0 8px #3fa2ff' : 'none' } : undefined}>
              {i + 1}
            </span>
          )
        })}
      </div>
      <div className="muted small">Brighter = more quests done. Red = missed workout. Underline = training day.</div>
    </div>
  )
}

// ---------------- WEEKLY REPORT ----------------
export function weekReport(s: State, monday: string) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i)).filter(d => d >= s.settings.startDate && d <= today())
  const ws = days.map(d => s.weights[d]).filter(Boolean) as number[]
  const prevWs = Array.from({ length: 7 }, (_, i) => s.weights[addDays(monday, i - 7)]).filter(Boolean) as number[]
  const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null)
  const foodDays = days.filter(d => (s.food[d]?.length ?? 0) > 0)
  const tot = foodDays.map(d => dayTotals(s, d))
  const training = days.filter(d => isTraining(s, d))
  const sessions = s.sessions.filter(x => days.includes(x.date))
  const perfect = days.filter(d => quests(s, d).every(q => q.done)).length
  return {
    monday, days: days.length,
    avgWeight: avg(ws), prevAvgWeight: avg(prevWs),
    avgCal: avg(tot.map(t => t.cal)), avgProtein: avg(tot.map(t => t.p)), avgFiber: avg(tot.map(t => t.fib)),
    foodDays: foodDays.length,
    avgSteps: avg(days.map(d => s.steps[d]).filter(v => v != null) as number[]),
    workouts: sessions.length, trainingDays: training.length,
    missed: training.filter(d => d < today() && !workedOut(s, d)).length,
    perfect, cleared: perfect >= 5,
    sessions,
  }
}

const f1 = (v: number | null, d = 0) => (v == null ? '—' : v.toFixed(d))

export function WeeklyReport({ s, monday, onClose }: { s: State; monday: string; onClose: () => void }) {
  const r = weekReport(s, monday)
  const [copied, setCopied] = useState(false)
  const change = r.avgWeight != null && r.prevAvgWeight != null ? r.avgWeight - r.prevAvgWeight : null
  const text = [
    `My fitness week ${monday} to ${addDays(monday, 6)}. Goal: ${s.settings.startWeight} → ${s.settings.goalWeight} lbs at ${s.settings.weeklyLoss} lb/week.`,
    `Avg weight: ${f1(r.avgWeight, 1)} lbs (prev week ${f1(r.prevAvgWeight, 1)}, change ${change == null ? '—' : change.toFixed(1)}).`,
    `Food logged ${r.foodDays}/${r.days} days. Avg ${f1(r.avgCal)} kcal (target ${s.settings.cal}), protein ${f1(r.avgProtein)}g (target ${s.settings.protein}), fiber ${f1(r.avgFiber)}g (target ${s.settings.fiber}).`,
    `Avg steps: ${f1(r.avgSteps)}.`,
    `Workouts: ${r.workouts} done, ${r.missed} missed of ${r.trainingDays} training days.`,
    ...r.sessions.map(x => `  ${x.date}: ` + x.exercises.map(e => `${e.name} ${e.sets.map(z => `${z.weight}x${z.reps}${z.rir ? (z.rir === 'F' ? 'F' : '@' + z.rir) : ''}`).join(', ')}`).join('; ')),
    `Perfect days: ${r.perfect}/7.`,
    `Coach me: what should I change next week?`,
  ].join('\n')
  const copy = async () => { await navigator.clipboard.writeText(text); setCopied(true) }
  return (
    <div className="overlay" onClick={onClose}>
      <div className="window popup report" onClick={e => e.stopPropagation()}>
        <div className="win-title">[ WEEKLY REPORT ]</div>
        <div className="muted small mono">{monday} → {addDays(monday, 6)}</div>
        <div className="report-grid">
          <div><span>WEIGHT AVG</span><b>{f1(r.avgWeight, 1)}</b><i className={change != null && change < 0 ? 'glow' : 'red-text'}>{change == null ? '' : `${change > 0 ? '+' : ''}${change.toFixed(1)} lbs`}</i></div>
          <div><span>WORKOUTS</span><b>{r.workouts}/{r.trainingDays}</b><i className={r.missed ? 'red-text' : 'muted'}>{r.missed} missed</i></div>
          <div><span>PROTEIN</span><b>{f1(r.avgProtein)}g</b><i className="muted">target {s.settings.protein}</i></div>
          <div><span>FIBER</span><b>{f1(r.avgFiber)}g</b><i className="muted">target {s.settings.fiber}</i></div>
          <div><span>CALORIES</span><b>{f1(r.avgCal)}</b><i className="muted">target {s.settings.cal}</i></div>
          <div><span>STEPS</span><b>{r.avgSteps == null ? '—' : Math.round(r.avgSteps).toLocaleString()}</b><i className="muted">avg/day</i></div>
        </div>
        <div className={`dungeon-result ${r.cleared ? 'win' : ''}`}>{r.cleared ? 'DUNGEON CLEARED' : `DUNGEON: ${r.perfect}/5 PERFECT DAYS`}</div>
        <button className="btn primary full" onClick={copy}>{copied ? 'Copied ✓ Paste it into Claude' : 'Copy for Claude'}</button>
        <button className="btn full mt" onClick={onClose}>Close</button>
      </div>
    </div>
  )
}

// ---------------- PROGRESS PICS ----------------
export function ProgressPics() {
  const [pics, setPics] = useState<Photo[]>([])
  const [a, setA] = useState<string | null>(null)
  const [b, setB] = useState<string | null>(null)
  const [split, setSplit] = useState(50)
  const input = useRef<HTMLInputElement>(null)
  const reload = () => allPhotos().then(ps => {
    const prog = ps.filter(p => p.kind === 'progress').sort((x, y) => x.date.localeCompare(y.date))
    setPics(prog)
    if (prog.length) { setA(v => v ?? prog[0].id); setB(prog[prog.length - 1].id) }
  })
  useEffect(() => { reload() }, [])
  const add = async (file: File) => {
    const data = await shrink(file, 1100, 0.82)
    await putPhoto({ id: `p${Date.now()}`, date: today(), kind: 'progress', data })
    reload()
  }
  const A = pics.find(p => p.id === a), B = pics.find(p => p.id === b)
  const lastDate = pics[pics.length - 1]?.date
  const due = !lastDate || diffDays(lastDate, today()) >= 7
  return (
    <div className="window">
      <div className="win-title">[ PROGRESS PICS ]</div>
      <div className={`small ${due ? 'glow' : 'muted'}`}>{due ? 'Weekly photo is due. Same spot, same light, same pose.' : `Next photo due ${addDays(lastDate!, 7)}.`}</div>
      <button className="btn primary full mt" onClick={() => input.current?.click()}>+ Add photo</button>
      <input ref={input} type="file" accept="image/*" hidden onChange={e => { e.target.files?.[0] && add(e.target.files[0]); e.target.value = '' }} />
      {A && B && A.id !== B.id && (
        <div className="compare mt">
          <img src={A.data} alt="Before" />
          <div className="compare-top" style={{ clipPath: `inset(0 0 0 ${split}%)` }}><img src={B.data} alt="After" /></div>
          <div className="compare-line" style={{ left: `${split}%` }} />
          <span className="tag l">{A.date}</span><span className="tag r">{B.date}</span>
          <input type="range" min={0} max={100} value={split} onChange={e => setSplit(+e.target.value)} />
        </div>
      )}
      {pics.length === 1 && <img className="single mt" src={pics[0].data} alt="Progress" />}
      {pics.length > 1 && <div className="muted small mt">Drag the slider. Tap a photo below to set it as Before (left) or After (right).</div>}
      <div className="thumbs">
        {pics.map(p => (
          <div key={p.id} className={`thumb ${p.id === a ? 'a' : ''} ${p.id === b ? 'b' : ''}`}>
            <img src={p.data} alt={p.date} onClick={() => (p.id === a ? setB(p.id) : setA(p.id))} />
            <div className="row between small"><span className="mono">{p.date.slice(5)}</span>
              <button className="icon small" onClick={() => confirm('Delete this photo?') && deletePhoto(p.id).then(() => { if (p.id === a) setA(null); reload() })}>✕</button></div>
          </div>
        ))}
      </div>
    </div>
  )
}

export const lastMonday = () => addDays(weekStart(today()), -7)
