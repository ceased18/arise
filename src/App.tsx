import { useEffect, useRef, useState } from 'react'
import { useStore, today, State, Food, uid, addDays, initialState } from './store'
import { penaltyFor, evaluate, quests, dayTotals, weightSeries, projectGoal, isTraining, weekStart, XP } from './game'
import { Workout } from './Workout'
import { AvatarCard, SystemLog, Heatmap, WeeklyReport, ProgressPics, lastMonday } from './extras'
import { fx, setSoundOn } from './fx'
import { pollHealth, post, planText } from './relay'
import { HealthSetup, ClaudeSetup, ClaudeFood } from './Setup'

type Tab = 'status' | 'train' | 'body' | 'food' | 'more'
type Update = (fn: (s: State) => State) => void
interface Msg { id: string; title: string; body?: string; tone?: 'red' | 'gold' }

export default function App() {
  const [s, update, setAll] = useStore()
  const [tab, setTab] = useState<Tab>(s.active ? 'train' : 'status')
  const [msgs, setMsgs] = useState<Msg[]>([])
  setSoundOn(s.settings.sound)
  const notify = (title: string, body?: string, tone?: Msg['tone']) => {
    setMsgs(m => [...m, { id: uid(), title, body, tone }])
    update(st => ({ ...st, log: [...st.log, { at: Date.now(), title, body, tone }].slice(-300) }))
    if (title.includes('LEVEL')) fx.level()
    else if (tone === 'gold') fx.record()
    else if (tone === 'red') fx.warn()
    else fx.quest()
  }
  const ev = evaluate(s)
  const [report, setReport] = useState<string | null>(null)
  const shownLevel = useRef(0)
  const [lastSync, setLastSync] = useState<number | null>(null)

  // ---- Health sync relay ----
  const relay = s.settings.relay
  const sRef = useRef(s); sRef.current = s
  const plan = planText(s)
  useEffect(() => {
    if (!relay) return
    const sync = async () => {
      try {
        const msgs = await pollHealth(relay)
        if (!msgs.length) return
        setLastSync(msgs[msgs.length - 1].time)
        const cur = sRef.current, t = today()
        const steps = { ...cur.steps }, weights = { ...cur.weights }
        for (const m of msgs) {
          if (m.steps != null) steps[m.date] = Math.max(steps[m.date] ?? 0, Math.round(m.steps))
          if (m.weight && weights[m.date] == null && m.weight > 50 && m.weight < 600) weights[m.date] = Math.round(m.weight * 10) / 10
        }
        const goal = cur.settings.steps
        if ((cur.steps[t] ?? 0) < goal && (steps[t] ?? 0) >= goal) notify('[QUEST COMPLETE]', `${steps[t].toLocaleString()} steps synced from Health. +20 XP`)
        if (cur.weights[t] == null && weights[t] != null) notify('[QUEST COMPLETE]', `Weigh-in synced from Health: ${weights[t]} lbs. +10 XP`)
        update(x => ({ ...x, steps: { ...x.steps, ...steps }, weights: { ...weights, ...x.weights } }))
      } catch { /* offline */ }
    }
    const postPlan = () => { post(relay, planText(sRef.current)); update(x => ({ ...x, planPosted: Date.now() })) }
    sync()
    const onVis = () => {
      if (document.visibilityState !== 'visible') return
      sync()
      if (Date.now() - sRef.current.planPosted > 3 * 3600e3) postPlan()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [relay])
  // post the plan whenever it changes (app open, day swap, workout finished)
  useEffect(() => {
    if (!relay) return
    const t = setTimeout(() => { post(relay, plan); update(x => ({ ...x, planPosted: Date.now() })) }, 800)
    return () => clearTimeout(t)
  }, [relay, plan])

  // Weekly report pops up once, the first time you open the app in a new week
  useEffect(() => {
    const lm = lastMonday()
    if (s.reportSeen !== lm && addDays(lm, 6) >= s.settings.startDate) { setReport(lm); update(st => ({ ...st, reportSeen: lm })) }
  }, [])

  // level-up window
  useEffect(() => {
    if (ev.level > s.seenLevel && shownLevel.current !== ev.level) {
      shownLevel.current = ev.level
      notify('[LEVEL UP]', `You are now Level ${ev.level}. Rank ${ev.rank}: ${ev.title}.`, 'gold')
      update(st => ({ ...st, seenLevel: ev.level }))
    } else if (ev.level < s.seenLevel) update(st => ({ ...st, seenLevel: ev.level }))
  }, [ev.level])

  // penalty-zone warning once per app open
  useEffect(() => {
    if (ev.penaltyZone) {
      const p = penaltyFor(ev.missRun, s.settings.penalty)
      notify('[PENALTY ZONE]', `Daily Quest failed on ${ev.lastMiss}${ev.missRun > 1 ? ` (${ev.missRun} in a row)` : ''}. −${p.xp} XP, $${p.money} added to your debt. Penalty Quest: complete a make-up session to escape. Miss again and the penalty doubles.`, 'red')
    }
  }, [])

  return (
    <div className={`app ${ev.penaltyZone ? 'red' : ''}`}>
      <main>
        {tab === 'status' && <Status s={s} ev={ev} go={setTab} openReport={setReport} setAnchor={(d, off) => update(st => ({ ...st, settings: { ...st.settings, anchor: d, anchorOffset: off } }))} />}
        {tab === 'train' && <Workout s={s} update={update} notify={notify} />}
        {tab === 'body' && <Body s={s} update={update} notify={notify} />}
        {tab === 'food' && <FoodScreen s={s} update={update} notify={notify} />}
        {tab === 'more' && <More s={s} update={update} setAll={setAll} owed={ev.owed} lastSync={lastSync} />}
      </main>
      <nav>
        {(['status', 'train', 'body', 'food', 'more'] as Tab[]).map(t => (
          <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
            {{ status: 'STATUS', train: s.active ? 'TRAIN ●' : 'TRAIN', body: 'BODY', food: 'FOOD', more: 'MORE' }[t]}
          </button>
        ))}
      </nav>
      {report && <WeeklyReport s={s} monday={report} onClose={() => setReport(null)} />}
      {msgs[0] && (
        <div className="overlay" onClick={() => setMsgs(m => m.slice(1))}>
          <div className={`window popup ${msgs[0].tone ?? ''}`}>
            <div className="win-title">{msgs[0].title}</div>
            {msgs[0].body && <p>{msgs[0].body}</p>}
            <div className="muted small center">tap to close</div>
          </div>
        </div>
      )}
    </div>
  )
}

// ---------------- STATUS ----------------
function useCountdown() {
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(t) }, [])
  const now = new Date(); const mid = new Date(now); mid.setHours(24, 0, 0, 0)
  const sec = Math.floor((mid.getTime() - now.getTime()) / 1000)
  return `${String(Math.floor(sec / 3600)).padStart(2, '0')}:${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`
}

function Status({ s, ev, go, setAnchor, openReport }: { s: State; ev: ReturnType<typeof evaluate>; go: (t: Tab) => void; openReport: (m: string) => void; setAnchor: (d: string, off: 0 | 1) => void }) {
  const t = today()
  const qs = quests(s, t)
  const left = useCountdown()
  const st = s.settings
  const latest = Object.keys(s.weights).sort().pop()
  const cur = latest ? s.weights[latest] : st.startWeight
  const pct = Math.max(0, Math.min(1, (st.startWeight - cur) / (st.startWeight - st.goalWeight)))
  const goTo: Record<string, Tab> = { workout: 'train', weigh: 'body', steps: 'body', protein: 'food', fiber: 'food', calories: 'food' }
  const wk = weekStart(t)
  // Flip today's parity: moves the every-other-day schedule by one day from today on
  const swapDay = (d: string) => {
    if (!confirm(isTraining(s, d) ? 'Make today a rest day? Training moves to tomorrow, then every other day.' : 'Make today a training day? Then every other day after.')) return
    setAnchor(d, isTraining(s, d) ? 1 : 0)
  }
  return (
    <div className="screen">
      {ev.penaltyZone && (
        <div className="window alert">
          <div className="win-title">[ PENALTY ZONE ]</div>
          <p>Daily Quest failed: {ev.lastMiss}{ev.missRun > 1 ? ` · ${ev.missRun} misses in a row` : ''}.</p>
          <p className="small">PENALTY QUEST: complete a make-up session to escape. Each miss in a row doubles the penalty{ev.missRun >= 3 ? '. Title revoked: you are Fallen until you escape.' : '.'}</p>
          <button className="btn primary full" onClick={() => go('train')}>Begin make-up quest</button>
        </div>
      )}
      <div className="window">
        <div className="win-title">[ STATUS ]</div>
        <AvatarCard s={s} ev={ev} />
        <div className="row between mt">
          <span className="mono">LV. {ev.level}</span>
          <span className="muted small mono">{ev.into}/{ev.need} XP</span>
        </div>
        <div className="bar"><div style={{ width: `${(ev.into / ev.need) * 100}%` }} /></div>
        <div className="stats">
          {Object.entries(ev.stats).map(([k, v]) => <div key={k}><span className="muted">{k}</span><b className="mono">{v}</b></div>)}
        </div>
        <div className="stats three">
          <div><span className="muted">STREAK</span><b className="mono">{ev.streak}</b></div>
          <div><span className="muted">SHIELD</span><b className="mono">{ev.shieldAvailable ? 'READY' : 'USED'}</b></div>
          <div className={ev.owed ? 'red-text' : ''}><span className="muted">DEBT</span><b className="mono">${ev.owed}</b></div>
        </div>
      </div>

      <div className="window">
        <div className="row between">
          <div className="win-title">[ DAILY QUEST ]</div>
          <span className="mono small glow">{left}</span>
        </div>
        <div className="row between">
          <div className="muted small">{isTraining(s, t) ? 'Training day. Failure to clear the dungeon will result in a penalty.' : 'Rest day. Recover, eat, walk.'}
            {isTraining(s, t) && !s.sessions.some(x => x.date === t) && (
              <div className={ev.nextPenalty ? 'red-text' : 'glow'}>{ev.nextPenalty ? `At stake: −${ev.nextPenalty.xp} XP · $${ev.nextPenalty.money}` : 'Shield ready: it will absorb one miss this week.'}</div>
            )}
          </div>
          {!s.sessions.some(x => x.date === t) && (
            <button className="btn small" onClick={() => swapDay(t)}>{isTraining(s, t) ? 'Make rest day' : 'Make training day'}</button>
          )}
        </div>
        {qs.map(q => (
          <button key={q.key} className={`quest ${q.done ? 'done' : ''}`} onClick={() => go(goTo[q.key])}>
            <span className="box">{q.done ? '✓' : ''}</span>
            <span className="grow">{q.label}</span>
            {q.detail && <span className="muted small mono">{q.detail}</span>}
            <span className="xp mono">+{q.xp}</span>
          </button>
        ))}
        <div className="muted small mt">All quests: +{XP.allDone} bonus XP</div>
      </div>

      <div className="window">
        <div className="win-title">[ WEEKLY DUNGEON ]</div>
        <div className="muted small">Clear 5 of 7 days with every quest done. Reward: +{XP.dungeon} XP.</div>
        <div className="dots">
          {Array.from({ length: 7 }, (_, i) => {
            const d = addDays(wk, i)
            const all = d >= st.startDate && d <= t && quests(s, d).every(q => q.done)
            return <span key={i} className={`${all ? 'on' : ''} ${d === t ? 'today' : ''}`}>{'MTWTFSS'[i]}</span>
          })}
        </div>
        <div className="muted small">{ev.weekPerfect}/5 · cleared so far: {ev.dungeonsCleared}</div>
      </div>

      <div className="window" onClick={() => go('body')}>
        <div className="win-title">[ TRANSFORMATION ]</div>
        <div className="row between mono"><span>{cur} lbs</span><span className="muted">→ {st.goalWeight}</span></div>
        <div className="bar"><div style={{ width: `${pct * 100}%` }} /></div>
        <div className="muted small">{(st.startWeight - cur).toFixed(1)} lost · {(cur - st.goalWeight).toFixed(1)} to go</div>
      </div>
      <SystemLog s={s} />
      <Heatmap s={s} />
      <div className="row gap">
        <button className="btn grow" onClick={() => openReport(weekStart(t))}>This week's report</button>
        <button className="btn grow" onClick={() => openReport(addDays(weekStart(t), -7))}>Last week's</button>
      </div>
    </div>
  )
}

// ---------------- BODY ----------------
function Body({ s, update, notify }: { s: State; update: Update; notify: (t: string, b?: string) => void }) {
  const t = today()
  const [w, setW] = useState(s.weights[t]?.toString() ?? '')
  const [steps, setSteps] = useState(s.steps[t]?.toString() ?? '')
  const ser = weightSeries(s)
  const proj = projectGoal(s)
  const st = s.settings
  const saveW = () => {
    const n = parseFloat(w); if (!n) return
    const first = s.weights[t] == null
    update(x => ({ ...x, weights: { ...x.weights, [t]: n } }))
    if (first) notify('[QUEST COMPLETE]', 'Weigh-in recorded. +10 XP')
  }
  const saveSteps = () => {
    const n = parseInt(steps); if (isNaN(n)) return
    const hit = n >= st.steps && (s.steps[t] ?? 0) < st.steps
    update(x => ({ ...x, steps: { ...x.steps, [t]: n } }))
    if (hit) notify('[QUEST COMPLETE]', `${n.toLocaleString()} steps. +20 XP`)
  }
  return (
    <div className="screen">
      <div className="window">
        <div className="win-title">[ WEIGH-IN ]</div>
        <div className="row gap">
          <input className="grow big-input" inputMode="decimal" placeholder="lbs" value={w} onChange={e => setW(e.target.value)} />
          <button className="btn primary" onClick={saveW}>Log</button>
        </div>
        <div className="row gap mt">
          <input className="grow" inputMode="numeric" placeholder="Steps today" value={steps} onChange={e => setSteps(e.target.value)} />
          <button className="btn" onClick={saveSteps}>Save steps</button>
        </div>
      </div>
      <div className="window">
        <div className="win-title">[ TREND ]</div>
        <Chart s={s} />
        <div className="muted small">
          {proj
            ? proj.date
              ? `Losing ${(-proj.perWeek).toFixed(1)} lb/week. Goal of ${st.goalWeight} projected ${proj.date}.`
              : `Trend is flat or up (${proj.perWeek >= 0 ? '+' : ''}${proj.perWeek.toFixed(1)} lb/week).`
            : 'Log 5+ weigh-ins to see a projection.'}
        </div>
        <div className="legend small"><span className="k raw" />daily <span className="k avg" />7-day avg <span className="k goal" />target pace</div>
      </div>
      <ProgressPics />
      <div className="window">
        <div className="win-title">[ LOG ]</div>
        {[...ser].reverse().slice(0, 30).map(p => (
          <div className="row between log" key={p.date}>
            <span className="mono">{p.date}</span>
            <span className="mono">{p.w}</span>
            <span className="muted mono small">avg {p.avg.toFixed(1)}</span>
            <button className="icon small" onClick={() => confirm(`Delete ${p.date}?`) && update(x => { const ws = { ...x.weights }; delete ws[p.date]; return { ...x, weights: ws } })}>✕</button>
          </div>
        ))}
      </div>
    </div>
  )
}

function Chart({ s }: { s: State }) {
  const ser = weightSeries(s).slice(-60)
  const st = s.settings
  if (ser.length < 2) return <div className="muted small chart-empty">Log at least 2 weigh-ins to draw the chart.</div>
  const W = 340, H = 160, P = 24
  const first = ser[0].date, last = ser[ser.length - 1].date
  const span = Math.max(1, (new Date(last).getTime() - new Date(first).getTime()) / 864e5)
  const target = (d: string) => st.startWeight - (st.weeklyLoss / 7) * Math.max(0, (new Date(d).getTime() - new Date(st.startDate).getTime()) / 864e5)
  const vals = ser.flatMap(p => [p.w, p.avg, target(p.date)])
  const lo = Math.floor(Math.min(...vals) - 1), hi = Math.ceil(Math.max(...vals) + 1)
  const x = (d: string) => P + ((new Date(d).getTime() - new Date(first).getTime()) / 864e5 / span) * (W - P - 6)
  const y = (v: number) => 6 + (1 - (v - lo) / (hi - lo)) * (H - 24)
  const line = (f: (p: typeof ser[0]) => number) => ser.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(f(p)).toFixed(1)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart">
      {[lo, (lo + hi) / 2, hi].map(v => <g key={v}><line x1={P} x2={W} y1={y(v)} y2={y(v)} className="grid" /><text x={2} y={y(v) + 4} className="axis">{Math.round(v)}</text></g>)}
      <path d={`M${x(first)},${y(target(first))} L${x(last)},${y(target(last))}`} className="goal" />
      <path d={line(p => p.w)} className="raw" />
      {ser.map(p => <circle key={p.date} cx={x(p.date)} cy={y(p.w)} r={2} className="dot" />)}
      <path d={line(p => p.avg)} className="avg" />
    </svg>
  )
}

// ---------------- FOOD ----------------
function FoodScreen({ s, update, notify }: { s: State; update: Update; notify: (t: string, b?: string, tone?: 'red' | 'gold') => void }) {
  const t = today()
  const tot = dayTotals(s, t)
  const st = s.settings
  const entries = s.food[t] ?? []
  const [pick, setPick] = useState<Food | null>(null)
  const [amt, setAmt] = useState('')
  const [custom, setCustom] = useState({ name: '', cal: '', p: '', c: '', f: '', fib: '' })
  const [save, setSave] = useState(false)

  type NewFood = { name: string; label: string; cal: number; p: number; c: number; f: number; fib: number }
  const logMany = (es: NewFood[]) => {
    const add = es.map(e => ({ id: uid(), at: Date.now(), ...e }))
    const before = quests(s, t)
    const after = quests({ ...s, food: { ...s.food, [t]: [...entries, ...add] } }, t)
    update(x => ({ ...x, food: { ...x.food, [t]: [...(x.food[t] ?? []), ...add] } }))
    const newly = after.filter(q => q.done && !before.find(b => b.key === q.key)?.done && q.key !== 'calories')
    const sum = (k: 'cal' | 'p') => Math.round(es.reduce((a, e) => a + e[k], 0))
    update(x => ({ ...x, log: [...x.log, { at: Date.now(), title: 'FOOD', body: `${es.map(e => `${e.name} ${e.label}`).join(', ')} · ${sum('cal')} kcal, ${sum('p')}g protein` }].slice(-300) }))
    if (newly.length) newly.forEach(q => notify('[QUEST COMPLETE]', `${q.label}. +${q.xp} XP`))
    else fx.tap()
  }
  const log = (e: NewFood) => logMany([e])

  const addPicked = () => {
    if (!pick) return
    const n = parseFloat(amt) || (pick.per === '100g' ? 0 : 1)
    if (!n) return
    const k = pick.per === '100g' ? n / 100 : n
    const r = (v: number) => Math.round(v * k * 10) / 10
    log({ name: pick.name, label: pick.per === '100g' ? `${n}g` : `×${n}`, cal: r(pick.cal), p: r(pick.p), c: r(pick.c), f: r(pick.f), fib: r(pick.fib) })
    setPick(null); setAmt('')
  }
  const addCustom = () => {
    const num = (v: string) => parseFloat(v) || 0
    if (!custom.name.trim()) return
    const m = { cal: num(custom.cal), p: num(custom.p), c: num(custom.c), f: num(custom.f), fib: num(custom.fib) }
    log({ name: custom.name.trim(), label: '×1', ...m })
    if (save) update(x => ({ ...x, foods: [...x.foods, { id: uid(), name: custom.name.trim(), per: 'serving', ...m }] }))
    setCustom({ name: '', cal: '', p: '', c: '', f: '', fib: '' }); setSave(false)
  }

  const Bar = ({ label, v, max, under }: { label: string; v: number; max: number; under?: boolean }) => (
    <div className="macro">
      <div className="row between small"><span>{label}</span><span className="mono">{Math.round(v)}/{max}</span></div>
      <div className={`bar thin ${under && v > max ? 'over' : ''}`}><div style={{ width: `${Math.min(100, (v / max) * 100)}%` }} /></div>
    </div>
  )

  return (
    <div className="screen">
      <div className="window">
        <div className="win-title">[ NUTRITION ]</div>
        <Bar label="Calories" v={tot.cal} max={st.cal} under />
        <Bar label="Protein g" v={tot.p} max={st.protein} />
        <Bar label="Fiber g" v={tot.fib} max={st.fiber} />
        <div className="muted small mono">carbs {Math.round(tot.c)}g · fat {Math.round(tot.f)}g</div>
      </div>

      <ClaudeFood s={s} onLog={logMany} />

      <div className="window">
        <div className="win-title">QUICK ADD</div>
        <div className="muted small" style={{ marginTop: -4, marginBottom: 8 }}>Add or edit staples in More › Staples, or tick “save as staple” below.</div>
        <div className="grid2">
          {s.foods.map(f => (
            <button key={f.id} className={`btn ${pick?.id === f.id ? 'primary' : ''}`} onClick={() => { setPick(f); setAmt(f.per === '100g' ? '' : '1') }}>
              {f.name}<span className="muted small block">{f.per === '100g' ? 'per 100g' : `${f.cal} kcal · ${f.p}p`}</span>
            </button>
          ))}
        </div>
        {pick && (
          <div className="row gap mt">
            <input className="grow" autoFocus inputMode="decimal" placeholder={pick.per === '100g' ? 'grams' : 'servings'} value={amt} onChange={e => setAmt(e.target.value)} onKeyDown={e => e.key === 'Enter' && addPicked()} />
            <span className="muted">{pick.per === '100g' ? 'g' : '×'}</span>
            <button className="btn primary" onClick={addPicked}>Add</button>
          </div>
        )}
      </div>

      <div className="window">
        <div className="win-title">DESCRIBE IT</div>
        <input className="full" placeholder="What did you eat?" value={custom.name} onChange={e => setCustom({ ...custom, name: e.target.value })} />
        <div className="grid5 mt">
          {(['cal', 'p', 'c', 'f', 'fib'] as const).map(k => (
            <input key={k} inputMode="decimal" placeholder={{ cal: 'kcal', p: 'prot', c: 'carb', f: 'fat', fib: 'fiber' }[k]} value={custom[k]} onChange={e => setCustom({ ...custom, [k]: e.target.value })} />
          ))}
        </div>
        <label className="check"><input type="checkbox" checked={save} onChange={e => setSave(e.target.checked)} /> Save as a quick-add staple</label>
        <button className="btn primary full" onClick={addCustom}>Log it</button>
      </div>

      <div className="window">
        <div className="win-title">TODAY</div>
        {!entries.length && <div className="muted small">Nothing logged yet.</div>}
        {entries.map(e => (
          <div className="row between log" key={e.id}>
            <span className="grow">{e.name} <span className="muted small">{e.label}</span></span>
            <span className="mono small">{Math.round(e.cal)} · {Math.round(e.p)}p · {Math.round(e.fib)}fib</span>
            <button className="icon small" onClick={() => update(x => ({ ...x, food: { ...x.food, [t]: (x.food[t] ?? []).filter(y => y.id !== e.id) } }))}>✕</button>
          </div>
        ))}
      </div>
    </div>
  )
}

// ---------------- MORE ----------------
function More({ s, update, setAll, owed, lastSync }: { s: State; update: Update; setAll: (s: State) => void; owed: number; lastSync: number | null }) {
  const st = s.settings
  const [routine, setRoutine] = useState(s.routine.join('\n'))
  const set = <K extends keyof State['settings']>(k: K, v: State['settings'][K]) => update(x => ({ ...x, settings: { ...x.settings, [k]: v } }))
  const num = (k: keyof State['settings']) => (
    <label className="field" key={k}>
      <span>{{ startWeight: 'Start weight', goalWeight: 'Goal weight', weeklyLoss: 'Target lb/week', cal: 'Calories', protein: 'Protein g', fiber: 'Fiber g', steps: 'Steps', penalty: 'Penalty $ per miss' }[k as string]}</span>
      <input inputMode="decimal" defaultValue={String(st[k])} onBlur={e => { const n = parseFloat(e.target.value); if (!isNaN(n)) set(k, n as never) }} />
    </label>
  )
  const exportData = () => {
    const blob = new Blob([JSON.stringify(s)], { type: 'application/json' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `arise-backup-${today()}.json`; a.click()
  }
  const importData = (file: File) => file.text().then(txt => {
    try { const d = JSON.parse(txt); if (d.v === 1 && confirm('Replace all data with this backup?')) setAll({ ...initialState(), ...d }) }
    catch { alert('That file is not an ARISE backup.') }
  })
  const editFood = (id: string, patch: Partial<Food>) => update(x => ({ ...x, foods: x.foods.map(f => (f.id === id ? { ...f, ...patch } : f)) }))

  return (
    <div className="screen">
      <HealthSetup s={s} update={update} lastSync={lastSync} />
      <ClaudeSetup s={s} update={update} />
      <div className="window">
        <div className="win-title">[ PLAYER ]</div>
        <label className="field"><span>Name</span><input defaultValue={st.name} onBlur={e => set('name', e.target.value || 'Player')} /></label>
        <label className="field"><span>First training day</span><input type="date" value={st.startDate} onChange={e => e.target.value && update(x => ({ ...x, settings: { ...x.settings, startDate: e.target.value, anchor: undefined, anchorOffset: undefined } }))} /></label>
        <div className="muted small">You train every other day counting from this date. XP is counted from here too.</div>
        {(['startWeight', 'goalWeight', 'weeklyLoss', 'cal', 'protein', 'fiber', 'steps', 'penalty'] as const).map(num)}
        <label className="check"><input type="checkbox" checked={st.sound} onChange={e => set('sound', e.target.checked)} /> Sounds and haptics</label>
      </div>
      <CalorieAdvisor s={s} apply={n => set('cal', n)} />

      <div className="window">
        <div className="win-title">[ DEBT LEDGER ]</div>
        <div className="row between"><span>Owed</span><b className={`mono ${owed ? 'red-text' : ''}`}>${owed}</b></div>
        <div className="muted small">Paid so far: ${s.debtPaid}. Pay it to the friend or charity you picked, then mark it settled.</div>
        <button className="btn full" disabled={!owed} onClick={() => confirm(`Mark $${owed} as paid?`) && update(x => ({ ...x, debtPaid: x.debtPaid + owed }))}>Mark settled</button>
      </div>

      <div className="window">
        <div className="win-title">[ ROUTINE ]</div>
        <div className="muted small">One exercise per line, in order. New sessions start with this list.</div>
        <textarea rows={Math.max(8, routine.split('\n').length + 1)} value={routine} onChange={e => setRoutine(e.target.value)} />
        <button className="btn primary full" onClick={() => update(x => ({ ...x, routine: routine.split('\n').map(l => l.trim()).filter(Boolean) }))}>Save routine</button>
      </div>

      <div className="window">
        <div className="win-title">[ STAPLES ]</div>
        <div className="muted small">Macros per serving or per 100g. Match these to your labels.</div>
        <button className="btn primary full mt" onClick={() => update(x => ({ ...x, foods: [{ id: uid(), name: 'New staple', per: 'serving', cal: 0, p: 0, c: 0, f: 0, fib: 0 }, ...x.foods] }))}>+ Add staple</button>
        {s.foods.map(f => (
          <div className="staple" key={f.id}>
            <div className="row gap">
              <input className="grow" defaultValue={f.name} onBlur={e => editFood(f.id, { name: e.target.value })} />
              <select value={f.per} onChange={e => editFood(f.id, { per: e.target.value as Food['per'] })}><option value="serving">serving</option><option value="100g">100g</option></select>
              <button className="icon small" onClick={() => confirm(`Remove ${f.name}?`) && update(x => ({ ...x, foods: x.foods.filter(y => y.id !== f.id) }))}>✕</button>
            </div>
            <div className="grid5">
              {(['cal', 'p', 'c', 'f', 'fib'] as const).map(k => (
                <label key={k} className="mini"><span>{k}</span><input inputMode="decimal" defaultValue={f[k]} onBlur={e => editFood(f.id, { [k]: parseFloat(e.target.value) || 0 })} /></label>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="window">
        <div className="win-title">[ DATA ]</div>
        <div className="muted small">Everything is saved on this phone. Export a backup now and then.</div>
        <div className="row gap mt">
          <button className="btn grow" onClick={exportData}>Export backup</button>
          <label className="btn grow center">Import<input type="file" accept="application/json" hidden onChange={e => e.target.files?.[0] && importData(e.target.files[0])} /></label>
        </div>
        <button className="btn danger full mt" onClick={() => confirm('Erase ALL data? This cannot be undone.') && setAll(initialState())}>Reset everything</button>
      </div>
    </div>
  )
}

// ---------------- CALORIES ----------------
/** Maintenance estimate: from your own logged food + weight trend once there's 14+ days of both, else bodyweight × 15. */
function CalorieAdvisor({ s, apply }: { s: State; apply: (n: number) => void }) {
  const st = s.settings
  const ser = weightSeries(s)
  const latest = ser[ser.length - 1]
  const w = latest?.avg ?? st.startWeight
  let tdee = Math.round(w * 15), how = 'estimate: bodyweight × 15 for lifting + ~10k steps'
  if (ser.length >= 2) {
    const end = latest.date, startD = addDays(end, -20)
    const first = ser.find(p => p.date >= startD)!
    const span = Math.max(1, (new Date(end).getTime() - new Date(first.date).getTime()) / 864e5)
    const days = Array.from({ length: Math.round(span) + 1 }, (_, i) => addDays(first.date, i)).filter(d => (s.food[d]?.length ?? 0) > 0)
    if (span >= 14 && days.length >= 10) {
      const intake = days.reduce((a, d) => a + dayTotals(s, d).cal, 0) / days.length
      tdee = Math.round(intake + ((first.avg - latest.avg) * 3500) / span)
      how = `measured from your last ${Math.round(span)} days of food + weight`
    }
  }
  const target = Math.round((tdee - st.weeklyLoss * 500) / 10) * 10
  const pct = (st.weeklyLoss / w) * 100
  return (
    <div className="window">
      <div className="win-title">[ CALORIE TARGET ]</div>
      <div className="row between"><span>Maintenance</span><b className="mono">~{tdee.toLocaleString()}</b></div>
      <div className="muted small">{how}</div>
      <div className="row between mt"><span>To lose {st.weeklyLoss} lb/week</span><b className="mono glow">{target.toLocaleString()} kcal</b></div>
      {pct > 1 && <div className="small red-text mt">That's {pct.toFixed(1)}% of your bodyweight a week. Above ~1% you start losing muscle and the hunger gets hard to stick with. 1–1.5 lb/week is the sweet spot at your size.</div>}
      {target < 1500 && <div className="small red-text mt">Under 1,500 kcal is hard to hit 160g protein and fiber on. Consider a slower rate.</div>}
      <button className="btn full mt" disabled={target === st.cal} onClick={() => apply(target)}>{target === st.cal ? 'Using this target' : `Use ${target.toLocaleString()} kcal`}</button>
      <div className="muted small mt">After 2 weeks of logging food and weight this switches to your real numbers.</div>
    </div>
  )
}
