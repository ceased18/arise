import { useEffect, useRef, useState } from 'react'
import { State, Session, SetEntry, RIR, ExLog, uid, today, lastSetsFor, isSetFilled } from './store'
import { e1rm, isTraining, prHistory } from './game'
import { MuscleMap, StrengthCharts } from './extras'
import { fx } from './fx'

type Update = (fn: (s: State) => State) => void
const RIRS: RIR[] = ['F', '0', '1', '2', '3']
const blank = (): SetEntry => ({ weight: '', reps: '', rir: '' })
const fmtSets = (sets: SetEntry[]) => sets.map(x => `${x.weight || '–'}×${x.reps || '–'}${x.rir ? (x.rir === 'F' ? ' F' : ` @${x.rir}`) : ''}`).join('  ·  ')
const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`

export function Workout({ s, update, notify }: { s: State; update: Update; notify: (title: string, body?: string, tone?: 'red' | 'gold') => void }) {
  const a = s.active
  const setActive = (fn: (a: Session) => Session) => update(st => (st.active ? { ...st, active: fn(st.active) } : st))

  const start = () => update(st => ({
    ...st,
    active: { id: uid(), date: today(), startedAt: Date.now(), exercises: st.routine.map(name => ({ name, sets: [blank()] })) },
  }))

  // keep the screen on mid-session
  useEffect(() => {
    if (!a || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    const get = () => navigator.wakeLock.request('screen').then(l => (lock = l)).catch(() => {})
    get()
    const onVis = () => document.visibilityState === 'visible' && get()
    document.addEventListener('visibilitychange', onVis)
    return () => { document.removeEventListener('visibilitychange', onVis); lock?.release() }
  }, [!!a])

  if (!a) return <NoSession s={s} start={start} update={update} />

  const finish = () => {
    const cleaned: Session = {
      ...a,
      finishedAt: Date.now(),
      exercises: a.exercises.map(e => ({ ...e, sets: e.sets.filter(isSetFilled) })).filter(e => e.sets.length),
    }
    if (!cleaned.exercises.length) { if (confirm('Nothing logged. Discard this session?')) update(st => ({ ...st, active: null })); return }
    const before = prHistory(s).best
    const prs: string[] = []
    for (const ex of cleaned.exercises) {
      const k = ex.name.trim().toLowerCase()
      const top = Math.max(0, ...ex.sets.map(x => e1rm(parseFloat(x.weight), parseFloat(x.reps))))
      if (before[k] != null && top > before[k]) prs.push(`${ex.name}: e1RM ${Math.round(before[k])} → ${Math.round(top)}`)
    }
    update(st => ({ ...st, sessions: [...st.sessions, cleaned], active: null }))
    notify('[QUEST COMPLETE]', isTraining(s, cleaned.date) ? 'Dungeon cleared. +50 XP' : 'Bonus session logged. Counts toward a make-up if you are in the Penalty Zone.')
    for (const p of prs) notify('[NEW RECORD]', p, 'gold')
  }

  return (
    <div className="screen">
      <SessionHeader a={a} onExit={() => {
        const logged = a.exercises.some(e => e.sets.some(isSetFilled))
        if (!logged || confirm('Leave and throw away the sets you entered?')) update(st => ({ ...st, active: null }))
      }} />
      <RestTimer />
      {a.exercises.map((ex, i) => (
        <ExerciseCard key={i} ex={ex} last={lastSetsFor(s, ex.name)}
          onChange={next => setActive(x => ({ ...x, exercises: x.exercises.map((e, j) => (j === i ? next : e)) }))}
          onRemove={() => confirm(`Remove ${ex.name} from this session?`) && setActive(x => ({ ...x, exercises: x.exercises.filter((_, j) => j !== i) }))}
          onMove={dir => setActive(x => {
            const list = [...x.exercises]; const j = i + dir
            if (j < 0 || j >= list.length) return x
            ;[list[i], list[j]] = [list[j], list[i]]
            return { ...x, exercises: list }
          })}
        />
      ))}
      <AddExercise onAdd={name => setActive(x => ({ ...x, exercises: [...x.exercises, { name, sets: [blank()] }] }))}
        onAddToRoutine={name => update(st => ({ ...st, routine: st.routine.includes(name) ? st.routine : [...st.routine, name] }))} />
      <div className="row gap">
        <button className="btn danger" onClick={() => confirm('Discard this whole session?') && update(st => ({ ...st, active: null }))}>Discard</button>
        <button className="btn primary grow" onClick={finish}>Finish session</button>
      </div>
    </div>
  )
}

function SessionHeader({ a, onExit }: { a: Session; onExit: () => void }) {
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(t) }, [])
  const sets = a.exercises.reduce((n, e) => n + e.sets.filter(isSetFilled).length, 0)
  return (
    <div className="window">
      <div className="row between">
        <div className="win-title">[ DUNGEON IN PROGRESS ]</div>
        <button className="btn small" onClick={onExit}>{sets ? 'Exit' : '← Back'}</button>
      </div>
      <div className="row between">
        <div className="big mono">{mmss((Date.now() - a.startedAt) / 1000)}</div>
        <div className="muted">{sets} sets logged</div>
      </div>
    </div>
  )
}

function RestTimer() {
  const [end, setEnd] = useState<number | null>(null)
  const [, tick] = useState(0)
  useEffect(() => {
    if (!end) return
    const t = setInterval(() => {
      tick(n => n + 1)
      if (Date.now() >= end) { setEnd(null); navigator.vibrate?.([200, 100, 200]) }
    }, 250)
    return () => clearInterval(t)
  }, [end])
  const left = end ? Math.max(0, (end - Date.now()) / 1000) : 0
  return (
    <div className="rest">
      <span className="muted">REST</span>
      {end ? <span className="mono glow">{mmss(left)}</span> : null}
      {[90, 120, 180].map(sec => <button key={sec} className="chip" onClick={() => setEnd(Date.now() + sec * 1000)}>{mmss(sec)}</button>)}
      {end && <button className="chip" onClick={() => setEnd(null)}>✕</button>}
    </div>
  )
}

function ExerciseCard({ ex, last, onChange, onRemove, onMove }: {
  ex: ExLog; last: SetEntry[] | null; onChange: (e: ExLog) => void; onRemove: () => void; onMove: (dir: -1 | 1) => void
}) {
  const setSet = (i: number, patch: Partial<SetEntry>) => onChange({ ...ex, sets: ex.sets.map((x, j) => (j === i ? { ...x, ...patch } : x)) })
  return (
    <div className="window ex">
      <div className="row between">
        <div className="ex-name">{ex.name}</div>
        <div className="row">
          <button className="icon" onClick={() => onMove(-1)} aria-label="Move up">↑</button>
          <button className="icon" onClick={() => onMove(1)} aria-label="Move down">↓</button>
          <button className="icon" onClick={onRemove} aria-label="Remove">✕</button>
        </div>
      </div>
      <div className="last mono">{last ? `LAST  ${fmtSets(last)}` : 'LAST  —  first time'}</div>
      <div className="set head"><span>#</span><span>lbs</span><span>reps</span><span>RIR</span><span /></div>
      {ex.sets.map((st, i) => (
        <div className="set" key={i}>
          <span className="muted mono">{i + 1}</span>
          <input inputMode="decimal" placeholder={last?.[i]?.weight ?? ''} value={st.weight} onChange={e => setSet(i, { weight: e.target.value })} />
          <input inputMode="numeric" placeholder={last?.[i]?.reps ?? ''} value={st.reps} onChange={e => setSet(i, { reps: e.target.value })} />
          <div className="rir">
            {RIRS.map(r => <button key={r} className={st.rir === r ? 'on' : ''} onClick={() => { fx.tap(); setSet(i, { rir: st.rir === r ? '' : r }) }}>{r}</button>)}
          </div>
          <button className="icon small" onClick={() => onChange({ ...ex, sets: ex.sets.filter((_, j) => j !== i) })} aria-label="Delete set">−</button>
        </div>
      ))}
      <div className="row gap">
        <button className="btn" disabled={!last} onClick={() => { if (!last) return; fx.tap(); onChange({ ...ex, sets: last.map(x => ({ ...x })) }) }}>Same as last</button>
        <button className="btn" onClick={() => {
          const prev = ex.sets[ex.sets.length - 1]
          onChange({ ...ex, sets: [...ex.sets, prev ? { ...prev } : blank()] })
        }}>+ Set</button>
      </div>
    </div>
  )
}

function AddExercise({ onAdd, onAddToRoutine }: { onAdd: (n: string) => void; onAddToRoutine: (n: string) => void }) {
  const [name, setName] = useState('')
  const [keep, setKeep] = useState(false)
  const ref = useRef<HTMLInputElement>(null)
  const add = () => {
    const n = name.trim(); if (!n) return
    onAdd(n); if (keep) onAddToRoutine(n)
    setName(''); ref.current?.blur()
  }
  return (
    <div className="window">
      <div className="win-title">ADD EXERCISE</div>
      <div className="row gap">
        <input ref={ref} className="grow" placeholder="Exercise name" value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} />
        <button className="btn primary" onClick={add}>Add</button>
      </div>
      <label className="check"><input type="checkbox" checked={keep} onChange={e => setKeep(e.target.checked)} /> Also add to my routine</label>
    </div>
  )
}

function NoSession({ s, start, update }: { s: State; start: () => void; update: Update }) {
  const [open, setOpen] = useState<string | null>(null)
  const training = isTraining(s, today())
  const doneToday = s.sessions.some(x => x.date === today())
  const hist = [...s.sessions].sort((a, b) => b.startedAt - a.startedAt)
  return (
    <div className="screen">
      <div className={`window ${training && !doneToday ? 'alert' : ''}`}>
        <div className="win-title">{training ? '[ TRAINING DAY ]' : '[ REST DAY ]'}</div>
        <p className="muted">{doneToday ? 'Today\'s dungeon is cleared.' : training ? 'A dungeon gate has opened. Clear it before midnight.' : 'Recover. Hit your food and steps.'}</p>
        <button className="btn primary full" onClick={start}>Start session</button>
        <p className="muted small">{s.routine.length} exercises loaded from your routine. Edit it in More.</p>
      </div>
      <MuscleMap s={s} />
      <StrengthCharts s={s} />
      <div className="win-title pad">HISTORY</div>
      {!hist.length && <p className="muted pad">No sessions yet.</p>}
      {hist.map(h => {
        const vol = h.exercises.reduce((n, e) => n + e.sets.reduce((m, x) => m + (parseFloat(x.weight) || 0) * (parseFloat(x.reps) || 0), 0), 0)
        const mins = h.finishedAt ? Math.round((h.finishedAt - h.startedAt) / 60000) : 0
        return (
          <div className="window" key={h.id} onClick={() => setOpen(open === h.id ? null : h.id)}>
            <div className="row between">
              <b>{h.date}</b>
              <span className="muted small">{mins} min · {Math.round(vol).toLocaleString()} lbs</span>
            </div>
            {open === h.id && (
              <div className="hist">
                {h.exercises.map((e, i) => <div key={i}><span className="ex-name small">{e.name}</span><div className="mono small muted">{fmtSets(e.sets)}</div></div>)}
                <button className="btn danger small" onClick={ev => { ev.stopPropagation(); confirm('Delete this session?') && update(st => ({ ...st, sessions: st.sessions.filter(x => x.id !== h.id) })) }}>Delete session</button>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
