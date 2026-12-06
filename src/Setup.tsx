import { useState } from 'react'
import { State, FoodEntry } from './store'
import { newTopic, post, planText } from './relay'

type Update = (fn: (s: State) => State) => void

const copy = (t: string) => navigator.clipboard.writeText(t)
function CopyBtn({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false)
  return <button className="btn small" onClick={() => copy(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500) })}>{done ? 'Copied ✓' : label}</button>
}
const Code = ({ text }: { text: string }) => (
  <div className="code"><span className="mono small">{text}</span><CopyBtn text={text} /></div>
)

// ---------------- HEALTH SYNC SETUP ----------------
export function HealthSetup({ s, update, lastSync }: { s: State; update: Update; lastSync: number | null }) {
  const [open, setOpen] = useState(!s.settings.relay)
  const topic = s.settings.relay
  const postUrl = `https://ntfy.sh/${topic}`
  const checkUrl = `https://ntfy.sh/${topic}/raw?poll=1&since=12h`
  const turnOn = () => {
    const t = newTopic()
    update(x => ({ ...x, settings: { ...x.settings, relay: t } }))
    post(t, planText({ ...s, settings: { ...s.settings, relay: t } }))
  }
  return (
    <div className="window">
      <div className="win-title">[ APPLE HEALTH SYNC ]</div>
      {!topic ? (
        <>
          <p className="small">Steps (and weight, if a scale or Oura writes it to Health) come in automatically through iPhone Shortcuts. They pass through ntfy.sh, a free relay, on a private random channel and are deleted after 12 hours.</p>
          <button className="btn primary full" onClick={turnOn}>Turn on Health sync</button>
        </>
      ) : (
        <>
          <div className="row between small">
            <span className="muted">Last sync</span>
            <span className="mono">{lastSync ? new Date(lastSync * 1000).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : 'waiting for first sync'}</span>
          </div>
          <div className="row gap mt">
            <a className="btn grow center" href="shortcuts://run-shortcut?name=ARISE%20Sync">Sync now</a>
            <button className="btn grow" onClick={() => setOpen(o => !o)}>{open ? 'Hide setup' : 'Setup steps'}</button>
          </div>
          {open && (
            <div className="steps small">
              <p className="muted">Do this once in the Shortcuts app. Keep this screen handy to copy the links. Your private channel:</p>
              <Code text={topic} />

              <h4>1 · Shortcut “ARISE Sync”</h4>
              <ol>
                <li>Shortcuts › <b>+</b> › name it exactly <b>ARISE Sync</b>.</li>
                <li>Add <b>Find Health Samples</b>: Type <b>Steps</b>, add filter <b>Start Date is Today</b>, set <b>Group By: Day</b>.</li>
                <li>Add <b>Calculate Statistics</b>: <b>Sum</b> of Health Samples. Then <b>Round Number</b> (Ones Place).</li>
                <li>Add <b>Find Health Samples</b>: Type <b>Weight</b>, filter <b>Start Date is Today</b>, Sort by <b>Start Date</b>, Order <b>Latest First</b>, Limit <b>1</b>.</li>
                <li>Add <b>Get Details of Health Samples</b> › <b>Value</b>.</li>
                <li>Add <b>Format Date</b>: Current Date, Date Format <b>Custom</b>: <span className="mono">yyyy-MM-dd</span></li>
                <li>Add <b>Text</b> and build this line, tapping in the blue variables where shown:
                  <div className="mono code-line">ARISE-HEALTH date=[Formatted Date] steps=[Rounded Number] weight=[Value]</div></li>
                <li>Add <b>Get Contents of URL</b>, paste this URL, tap ▸ Show More: Method <b>POST</b>, Request Body <b>File</b>, File = the <b>Text</b> variable.
                  <Code text={postUrl} /></li>
              </ol>
              <p className="muted">Test: run it, come back here and the step count shows on Body. The first run asks for Health access: allow Steps and Weight. If your steps come out higher than the Health app shows (iPhone + Oura double counting), add the filter <b>Source is</b> your iPhone in step 2.</p>

              <h4>2 · Shortcut “ARISE Check” (quest alerts)</h4>
              <p className="muted">ARISE writes the alert text itself (with the current penalty at stake) and this shortcut just shows it. It stays silent on rest days and once you’ve finished the day’s session.</p>
              <ol>
                <li>New shortcut named <b>ARISE Check</b>.</li>
                <li><b>Get Contents of URL</b> (method GET) with:<Code text={checkUrl} /></li>
                <li><b>Format Date</b>: Current Date, Date Format <b>Custom</b>: <Code text="yyyy-MM-dd-HH" /></li>
                <li><b>Match Text</b>: pattern below (tap in the <b>Formatted Date</b> variable where shown), in <b>Contents of URL</b>.
                  <div className="mono code-line">MSG [Formatted Date] ([^|]+)</div></li>
                <li><b>If</b> Matches <b>has any value</b>:
                  <ul>
                    <li><b>Get Item from List</b>: <b>Last Item</b> from Matches.</li>
                    <li><b>Get Group from Matched Text</b>: <b>Group At Index 1</b> in Item from List.</li>
                    <li><b>If</b> Group <b>does not contain</b> <span className="mono">NONE</span> → <b>Show Notification</b>: the <b>Group</b> variable, title <span className="mono">ARISE</span>.</li>
                  </ul>
                </li>
                <li><b>Otherwise</b> → <b>Show Notification</b>: <span className="mono">[SYSTEM] No signal from the Player. Open ARISE.</span></li>
              </ol>

              <h4>3 · Automations</h4>
              <p>Shortcuts › Automation › <b>+</b> › <b>Time of Day</b>. Use these exact times (the alerts are keyed to the hour). For each, choose <b>Run Immediately</b> and turn off <b>Notify When Run</b>:</p>
              <ul>
                <li><b>6:00 AM</b> › <b>ARISE Check</b>: “Daily Quest arrived” on training days</li>
                <li><b>8:00 AM</b> › <b>ARISE Sync</b></li>
                <li><b>6:00 PM</b> › <b>ARISE Check</b>: warning, 6 hours left</li>
                <li><b>9:00 PM</b> › <b>ARISE Check</b>: final warning</li>
                <li><b>11:45 PM</b> › <b>ARISE Sync</b>: final step count for the day</li>
              </ul>
              <p className="muted">iPhone locks Health data while the phone is locked, so a timed sync can miss. Opening ARISE, or tapping Sync now, fills the gap. ARISE refreshes the alerts every time you open it and the moment you finish a session; if you haven’t opened it for 12+ hours you get the “No signal” nudge instead.</p>
              <button className="btn danger small mt" onClick={() => confirm('Turn off Health sync? Your Shortcuts will need the new channel if you turn it back on.') && update(x => ({ ...x, settings: { ...x.settings, relay: '' } }))}>Turn off sync</button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

// ---------------- CLAUDE ----------------
export function claudeInstructions(s: State) {
  const st = s.settings
  const staples = s.foods.map(f => `- ${f.name}: ${f.cal} kcal, ${f.p}g protein, ${f.c}g carbs, ${f.f}g fat, ${f.fib}g fiber per ${f.per === '100g' ? '100g' : 'serving'}`).join('\n')
  return `You are the nutrition logger and coach for my fitness app, ARISE. I'm cutting from ${st.startWeight} to ${st.goalWeight} lbs at ${st.weeklyLoss} lb/week. I'll send food photos, descriptions, or both.

For every meal I send:
1. Identify each food and estimate the amount (grams for whole foods, servings for packaged ones). If something big is unclear (oil, sauce, portion size), make your best estimate and state the assumption in one short line. Only ask a question if the photo is unreadable.
2. Estimate calories, protein, carbs, fat and fiber per item from standard nutrition data (USDA for whole foods, the label for packaged foods when visible).
3. Reply with a short table, then put exactly one line at the very end, in plain text (not a code block), in this format:
ARISE-FOOD [{"name":"Chicken thighs","amount":"200g","cal":354,"p":48,"c":0,"f":17,"fib":0}]
Numbers only in cal, p, c, f, fib. One object per item. Always include this line when I've eaten something.

My staples (use these exact macros when they show up):
${staples}

Daily targets: ${st.cal} kcal, ${st.protein}g protein, ${st.fiber}g fiber.
When I ask what to eat or how I'm doing, coach me toward those targets: high protein, high fiber, filling, simple. Be brief and direct. If I paste an ARISE weekly report, review the week and give me 3 concrete changes for next week.`
}

export function ClaudeSetup({ s, update }: { s: State; update: Update }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="window">
      <div className="win-title">[ CLAUDE ]</div>
      <p className="small">Snap food in the Claude app (uses your Claude plan, no API cost). Claude replies with an ARISE line; copy the reply and tap <b>Paste from Claude</b> on the Food tab.</p>
      <button className="btn full" onClick={() => setOpen(o => !o)}>{open ? 'Hide setup' : 'Setup steps'}</button>
      {open && (
        <div className="steps small">
          <ol>
            <li>In the Claude app: <b>Projects</b> › <b>Create project</b> › name it <b>ARISE</b>.</li>
            <li>Open the project’s <b>Instructions</b> and paste these:
              <div className="row gap mt"><CopyBtn text={claudeInstructions(s)} label="Copy instructions" /></div>
              <p className="muted">They include your current staples and targets. Copy them again after you change either.</p></li>
            <li>Open the project in Safari or the app, copy its link and paste it here so the Open Claude button goes straight to it:
              <input className="mt" placeholder="https://claude.ai/project/…" defaultValue={s.settings.claudeUrl} onBlur={e => update(x => ({ ...x, settings: { ...x.settings, claudeUrl: e.target.value.trim() } }))} /></li>
            <li>To log: start a chat in the project, send a photo or “200g chicken thighs and a cup of rice”, long-press Claude’s reply › <b>Copy</b>, then in ARISE › Food › <b>Paste from Claude</b>.</li>
          </ol>
        </div>
      )}
    </div>
  )
}

// ---------------- PASTE FROM CLAUDE (Food tab) ----------------
type Item = { name: string; amount: string; cal: number; p: number; c: number; f: number; fib: number }

export function parseFood(text: string): Item[] | null {
  const i = text.lastIndexOf('ARISE-FOOD')
  if (i < 0) return null
  const m = text.slice(i).match(/\[[\s\S]*?\](?=\s*(?:`{3})?\s*$|\s*\n)/) ?? text.slice(i).match(/\[[\s\S]*\]/)
  if (!m) return null
  try {
    const arr = JSON.parse(m[0].replace(/[“”]/g, '"'))
    if (!Array.isArray(arr)) return null
    const n = (v: unknown) => Math.round((parseFloat(String(v)) || 0) * 10) / 10
    return arr.map((x: Record<string, unknown>) => ({ name: String(x.name ?? 'Food'), amount: String(x.amount ?? ''), cal: n(x.cal), p: n(x.p), c: n(x.c), f: n(x.f), fib: n(x.fib) }))
  } catch { return null }
}

export function ClaudeFood({ s, onLog }: { s: State; onLog: (e: Omit<FoodEntry, 'id'>[]) => void }) {
  const [items, setItems] = useState<Item[] | null>(null)
  const [manual, setManual] = useState(false)
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  const url = s.settings.claudeUrl || 'https://claude.ai/new'

  const load = (t: string) => {
    const r = parseFood(t)
    if (!r || !r.length) { setErr('No ARISE-FOOD line found. Copy Claude’s whole reply (long-press › Copy) and try again.'); return }
    setErr(''); setItems(r); setManual(false); setText('')
  }
  const paste = async () => {
    try { load(await navigator.clipboard.readText()) }
    catch { setManual(true); setErr('') }
  }
  const edit = (i: number, k: keyof Item, v: string) => setItems(it => it!.map((x, j) => (j === i ? { ...x, [k]: k === 'name' || k === 'amount' ? v : parseFloat(v) || 0 } : x)))
  const total = items?.reduce((a, x) => ({ cal: a.cal + x.cal, p: a.p + x.p, fib: a.fib + x.fib }), { cal: 0, p: 0, fib: 0 })

  return (
    <div className="window">
      <div className="win-title">LOG WITH CLAUDE</div>
      <div className="row gap">
        <a className="btn grow center" href={url} target="_blank" rel="noreferrer">📷 Open Claude</a>
        <button className="btn primary grow" onClick={paste}>Paste from Claude</button>
      </div>
      {manual && (
        <div className="mt">
          <div className="muted small">Paste Claude’s reply here:</div>
          <textarea rows={4} value={text} onChange={e => setText(e.target.value)} />
          <button className="btn full" onClick={() => load(text)}>Read it</button>
        </div>
      )}
      {err && <div className="small red-text mt">{err}</div>}
      {items && (
        <div className="mt">
          <div className="muted small">Check the numbers, fix anything off, then log.</div>
          {items.map((x, i) => (
            <div className="staple" key={i}>
              <div className="row gap">
                <input className="grow" value={x.name} onChange={e => edit(i, 'name', e.target.value)} />
                <input style={{ width: 80 }} value={x.amount} onChange={e => edit(i, 'amount', e.target.value)} />
                <button className="icon small" onClick={() => setItems(it => it!.filter((_, j) => j !== i))}>✕</button>
              </div>
              <div className="grid5">
                {(['cal', 'p', 'c', 'f', 'fib'] as const).map(k => (
                  <label key={k} className="mini"><span>{k}</span><input inputMode="decimal" value={x[k]} onChange={e => edit(i, k, e.target.value)} /></label>
                ))}
              </div>
            </div>
          ))}
          {total && <div className="mono small mt">Total {Math.round(total.cal)} kcal · {Math.round(total.p)}g protein · {Math.round(total.fib)}g fiber</div>}
          <div className="row gap mt">
            <button className="btn" onClick={() => setItems(null)}>Cancel</button>
            <button className="btn primary grow" disabled={!items.length} onClick={() => {
              onLog(items.map(x => ({ name: x.name, label: x.amount || '×1', cal: x.cal, p: x.p, c: x.c, f: x.f, fib: x.fib, at: Date.now() })))
              setItems(null)
            }}>Log {items.length} item{items.length === 1 ? '' : 's'}</button>
          </div>
        </div>
      )}
    </div>
  )
}
