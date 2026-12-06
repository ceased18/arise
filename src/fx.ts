// Sound (synthesized, no files) and haptics.
let ctx: AudioContext | null = null
export let soundOn = true
export const setSoundOn = (v: boolean) => { soundOn = v }

function tone(freqs: number[], dur = 0.12, type: OscillatorType = 'sine', gap = 0.09) {
  if (!soundOn) return
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') ctx.resume()
    freqs.forEach((f, i) => {
      const o = ctx!.createOscillator(), g = ctx!.createGain()
      const t = ctx!.currentTime + i * gap
      o.type = type; o.frequency.value = f
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.18, t + 0.01)
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      o.connect(g).connect(ctx!.destination)
      o.start(t); o.stop(t + dur + 0.02)
    })
  } catch { /* no audio */ }
}

// iOS Safari has no vibrate(); toggling a native switch input gives a haptic tick on iOS 18+.
function tick() {
  if ('vibrate' in navigator) { navigator.vibrate(30); return }
  const label = document.createElement('label')
  const input = document.createElement('input')
  input.type = 'checkbox'; input.setAttribute('switch', '')
  label.style.display = 'none'
  label.appendChild(input); document.body.appendChild(label)
  label.click(); label.remove()
}

export const fx = {
  tap: () => tick(),
  quest: () => { tone([660, 990], 0.14, 'triangle'); tick() },
  record: () => { tone([523, 659, 784, 1047], 0.18, 'triangle', 0.08); tick(); setTimeout(tick, 120) },
  level: () => { tone([392, 523, 659, 784, 1047, 1319], 0.25, 'sawtooth', 0.07); tick(); setTimeout(tick, 150); setTimeout(tick, 300) },
  warn: () => { tone([220, 165], 0.3, 'square', 0.18); tick(); setTimeout(tick, 200) },
}
