/**
 * On the Dot's sound: a quiet layer over what the screen already shows.
 *
 * The board is an instrument. Each of its ten rows is one note of a G major
 * pentatonic scale, low at the top (#1–10) and rising toward the target, and
 * #100 is the G two octaves above the first row. Closer sounds higher and
 * brighter, and because the scale is pentatonic, any four guesses make a
 * pleasant little tune ("your Dot's tune", replayed on the results).
 *
 * Everything is synthesised with Web Audio: no files to load, exact pitches.
 * Rules this follows:
 * - Sound only ever repeats what is on screen; nothing depends on hearing it.
 * - Silence while the player thinks: no typing, button or timer sounds.
 * - On by default, with a toggle (remembered per device). On iPhone, Web
 *   Audio is "ambient": it obeys the silent switch and mixes with music.
 * - Audio starts only after a tap or key press (browsers require it).
 */
import type { GuessResult } from '../../supabase/functions/_shared/contracts.ts'
import { hitRank, MAX_SCORE, ON_THE_DOT } from './score'

// ---------------------------------------------------------------------------
// Pitch: the board as a scale (pure, tested)
// ---------------------------------------------------------------------------

/** G major pentatonic, in semitones above G: G A B D E. */
const PENTATONIC = [0, 2, 4, 7, 9]
/** G4. Phone speakers barely reproduce anything much lower. */
const ROOT_HZ = 392

/** The scale step for a rank: its row (0 for #1–10 … 9 for #91–99), and 10 for #100. */
export function stepForRank(rank: number): number {
  if (rank >= 100) return 10
  return Math.floor((Math.max(1, rank) - 1) / 10)
}

/** The frequency of a scale step: 0 is G4, 5 is G5, 10 is G6. */
export function noteHz(step: number): number {
  const octave = Math.floor(step / 5)
  const degree = ((step % 5) + 5) % 5
  return ROOT_HZ * 2 ** (octave + PENTATONIC[degree] / 12)
}

/** The closing chord after your tune, as scale steps: brighter the better the day. */
export function closingChord(score: number, guesses: readonly Pick<GuessResult, 'outcome' | 'rank'>[]): number[] {
  if (score >= MAX_SCORE || guesses.some((g) => hitRank(g) === 100)) return [5, 7, 8, 10]
  if (score >= 4 * ON_THE_DOT) return [5, 7, 10]
  if (score >= 4 * 50) return [3, 5]
  return [0]
}

// ---------------------------------------------------------------------------
// On/off, remembered per device
// ---------------------------------------------------------------------------

const SOUND_KEY = 'otd-sound'
let enabled = readEnabled()
const listeners = new Set<(on: boolean) => void>()

function readEnabled(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== 'off'
  } catch {
    return true
  }
}

export function isSoundOn(): boolean {
  return enabled
}

export function setSoundOn(on: boolean): void {
  enabled = on
  try {
    localStorage.setItem(SOUND_KEY, on ? 'on' : 'off')
  } catch {
    /* private mode: for this visit only */
  }
  if (on) unlockAudio()
  listeners.forEach((fn) => fn(on))
}

export function onSoundChange(fn: (on: boolean) => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// ---------------------------------------------------------------------------
// The audio graph, created on the first tap or key press
// ---------------------------------------------------------------------------

let ctx: AudioContext | null = null
/** Dry mix, into a gentle limiter. */
let out: GainNode | null = null
/** Sends to a short room reverb and a quick echo: the "air" around each note. */
let reverbSend: GainNode | null = null
let echoSend: GainNode | null = null
let noiseBuffer: AudioBuffer | null = null

/** A small room: stereo noise fading out, as a reverb impulse. */
function roomImpulse(ac: AudioContext, seconds: number, decay: number): AudioBuffer {
  const length = Math.floor(ac.sampleRate * seconds)
  const buffer = ac.createBuffer(2, length, ac.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch)
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** decay
  }
  return buffer
}

function buildGraph(ac: AudioContext): void {
  const limiter = ac.createDynamicsCompressor()
  limiter.threshold.value = -14
  limiter.knee.value = 6
  limiter.ratio.value = 3
  limiter.attack.value = 0.003
  limiter.release.value = 0.2
  limiter.connect(ac.destination)

  out = ac.createGain()
  out.gain.value = 0.62
  out.connect(limiter)

  const reverb = ac.createConvolver()
  reverb.buffer = roomImpulse(ac, 1.6, 2.6)
  reverbSend = ac.createGain()
  reverbSend.gain.value = 0.26
  reverbSend.connect(reverb).connect(out)

  // A quick echo, darkened a little on every repeat.
  const delay = ac.createDelay(1)
  delay.delayTime.value = 0.17
  const darken = ac.createBiquadFilter()
  darken.type = 'lowpass'
  darken.frequency.value = 3200
  const feedback = ac.createGain()
  feedback.gain.value = 0.3
  echoSend = ac.createGain()
  echoSend.gain.value = 0.16
  echoSend.connect(delay)
  delay.connect(darken)
  darken.connect(feedback).connect(delay)
  darken.connect(out)
}

/** Creates or resumes audio. Must run inside a tap/click/key handler the first time. */
export function unlockAudio(): void {
  if (typeof window === 'undefined' || !enabled) return
  try {
    // Safari: stay "ambient", so the silent switch is respected and music keeps playing.
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
    if (session && session.type !== 'ambient') session.type = 'ambient'
    if (!ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return
      ctx = new Ctor()
      buildGraph(ctx)
    }
    if (ctx.state === 'suspended') void ctx.resume()
  } catch {
    ctx = null
  }
}

/** Unlocks audio on the first tap or key press anywhere. Call once at startup. */
export function installAudioUnlock(): void {
  if (typeof window === 'undefined') return
  const events = ['pointerdown', 'touchend', 'keydown', 'click'] as const
  const handler = () => {
    unlockAudio()
    if (ctx?.state === 'running') events.forEach((e) => window.removeEventListener(e, handler, true))
  }
  events.forEach((e) => window.addEventListener(e, handler, true))
}

/** The context, if sound is on and audio is allowed to play. */
function live(): AudioContext | null {
  if (!enabled || !ctx || !out) return null
  if (ctx.state !== 'running') {
    void ctx.resume()
    return null
  }
  return ctx
}

/** Where a voice plays: panned left–right, dry into the mix plus `wet` into the room and echo. */
function bus(ac: AudioContext, pan = 0, wet = 1): AudioNode {
  const panner = ac.createStereoPanner()
  panner.pan.value = Math.max(-1, Math.min(1, pan))
  panner.connect(out!)
  if (wet > 0) {
    const send = ac.createGain()
    send.gain.value = wet
    panner.connect(send)
    send.connect(reverbSend!)
    send.connect(echoSend!)
  }
  return panner
}

// ---------------------------------------------------------------------------
// Voices
// ---------------------------------------------------------------------------

interface PluckOpts {
  gain?: number
  dur?: number
  /** 0 dull … 1 bright: how far the filter opens on the strike. */
  bright?: number
  pan?: number
  wet?: number
}

/**
 * A plucked, ringing note: a triangle and a quieter sawtooth detuned a few
 * cents apart (a slow shimmer), a sine an octave up for sparkle, through a
 * resonant low-pass that snaps open on the strike and closes as it rings.
 */
function pluck(freq: number, delay: number, opts: PluckOpts = {}): void {
  const ac = live()
  if (!ac) return
  const at = ac.currentTime + delay
  const dur = opts.dur ?? 0.7
  const bright = opts.bright ?? 0.6
  const gain = opts.gain ?? 0.45

  const filter = ac.createBiquadFilter()
  filter.type = 'lowpass'
  filter.Q.value = 2.2
  filter.frequency.setValueAtTime(1800 + 7000 * bright, at)
  filter.frequency.exponentialRampToValueAtTime(700 + 1400 * bright, at + dur * 0.55)
  const env = ac.createGain()
  env.gain.setValueAtTime(0, at)
  env.gain.linearRampToValueAtTime(gain, at + 0.003)
  env.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  filter.connect(env).connect(bus(ac, opts.pan, opts.wet))

  const layers: Array<[OscillatorType, number, number, number]> = [
    ['triangle', 1, -7, 1],
    ['sawtooth', 1, 7, 0.28],
    ['sine', 2, 0, 0.22],
  ]
  for (const [type, ratio, cents, level] of layers) {
    const osc = ac.createOscillator()
    osc.type = type
    osc.frequency.value = freq * ratio
    osc.detune.value = cents
    const g = ac.createGain()
    g.gain.value = level
    osc.connect(g).connect(filter)
    osc.start(at)
    osc.stop(at + dur + 0.05)
  }
}

/** #100's bell: inharmonic partials, a long ring, lots of room. */
function bell(delay: number, pan = 0): void {
  const ac = live()
  if (!ac) return
  const at = ac.currentTime + delay
  const freq = noteHz(10)
  const dest = bus(ac, pan, 1.4)
  const partials: Array<[number, number, number]> = [
    [1, 0.5, 2.4],
    [2.76, 0.16, 1.2],
    [5.4, 0.08, 0.7],
    [8.93, 0.04, 0.4],
  ]
  for (const [ratio, level, decay] of partials) {
    const osc = ac.createOscillator()
    osc.frequency.value = freq * ratio
    const env = ac.createGain()
    env.gain.setValueAtTime(0, at)
    env.gain.linearRampToValueAtTime(level, at + 0.002)
    env.gain.exponentialRampToValueAtTime(0.0001, at + decay)
    osc.connect(env).connect(dest)
    osc.start(at)
    osc.stop(at + decay + 0.05)
  }
}

/** One second of white noise, made once and looped wherever needed. */
function noise(ac: AudioContext): AudioBuffer {
  if (!noiseBuffer) {
    noiseBuffer = ac.createBuffer(1, ac.sampleRate, ac.sampleRate)
    const data = noiseBuffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  return noiseBuffer
}

/** Filtered white noise, for breaths, whooshes and clicks. */
function hiss(
  delay: number,
  opts: { dur: number; gain: number; type: BiquadFilterType; freq: number; to?: number; q?: number; attack?: number; pan?: number; wet?: number },
): void {
  const ac = live()
  if (!ac) return
  const at = ac.currentTime + delay
  const src = ac.createBufferSource()
  src.buffer = noise(ac)
  src.loop = true
  const filter = ac.createBiquadFilter()
  filter.type = opts.type
  filter.Q.value = opts.q ?? 0.8
  filter.frequency.setValueAtTime(opts.freq, at)
  if (opts.to) filter.frequency.exponentialRampToValueAtTime(opts.to, at + opts.dur)
  const env = ac.createGain()
  env.gain.setValueAtTime(0, at)
  env.gain.linearRampToValueAtTime(opts.gain, at + (opts.attack ?? 0.003))
  env.gain.exponentialRampToValueAtTime(0.0001, at + opts.dur)
  src.connect(filter).connect(env).connect(bus(ac, opts.pan, opts.wet ?? 0.3))
  src.start(at)
  src.stop(at + opts.dur + 0.02)
}

/** Short taps on Android (iOS Safari has no web vibration). Same on/off as sound. */
function buzz(pattern: number | number[]): void {
  if (!enabled || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return
  try {
    navigator.vibrate(pattern)
  } catch {
    /* not allowed here */
  }
}

// ---------------------------------------------------------------------------
// The game's sounds, timed to the existing animations
// ---------------------------------------------------------------------------

/** Left to right across the board, by the dot's column. */
function panFor(rank: number): number {
  const col = (Math.max(1, Math.min(100, rank)) - 1) % 10
  return ((col - 4.5) / 4.5) * 0.6
}

/** Seconds per step of the climb up the scale to a guess's row. */
const CLIMB_STEP = 0.028

/** A few bright high notes with lots of room, like light catching. */
function sparkle(delay: number, steps = [12, 14]): void {
  steps.forEach((s, i) => pluck(noteHz(s), delay + i * 0.06, { gain: 0.12, dur: 0.5, bright: 1, pan: i % 2 ? 0.5 : -0.5, wet: 1.4 }))
}

/**
 * Off the board, a repeat, or time's up: a "bwomp" that bends down and wobbles.
 * Deflating, but soft, never a buzzer.
 */
function bwomp(delay: number, gain = 0.2): void {
  const ac = live()
  if (!ac) return
  const at = ac.currentTime + delay
  const osc = ac.createOscillator()
  osc.type = 'square'
  osc.frequency.setValueAtTime(311, at)
  osc.frequency.exponentialRampToValueAtTime(207, at + 0.26)
  const wobble = ac.createOscillator()
  wobble.frequency.value = 7
  const depth = ac.createGain()
  depth.gain.value = 9
  wobble.connect(depth).connect(osc.frequency)
  const filter = ac.createBiquadFilter()
  filter.type = 'lowpass'
  filter.Q.value = 4
  filter.frequency.setValueAtTime(1400, at)
  filter.frequency.exponentialRampToValueAtTime(500, at + 0.3)
  const env = ac.createGain()
  env.gain.setValueAtTime(0, at)
  env.gain.linearRampToValueAtTime(gain, at + 0.012)
  env.gain.setValueAtTime(gain, at + 0.12)
  env.gain.exponentialRampToValueAtTime(0.0001, at + 0.34)
  osc.connect(filter).connect(env).connect(bus(ac, 0, 0.35))
  for (const o of [osc, wobble]) {
    o.start(at)
    o.stop(at + 0.38)
  }
}

/**
 * Tension while a guess is on its way: a filtered whoosh and a low note both
 * rising. Returns a stop, called the moment the answer lands (it also stops
 * itself after a second, in case the answer never comes).
 */
export function startRiser(): () => void {
  const ac = live()
  if (!ac) return () => {}
  const at = ac.currentTime
  const env = ac.createGain()
  env.gain.setValueAtTime(0, at)
  env.gain.linearRampToValueAtTime(1, at + 0.5)
  env.connect(bus(ac, 0, 0.5))

  const whoosh = ac.createBufferSource()
  whoosh.buffer = noise(ac)
  whoosh.loop = true
  const band = ac.createBiquadFilter()
  band.type = 'bandpass'
  band.Q.value = 3
  band.frequency.setValueAtTime(450, at)
  band.frequency.exponentialRampToValueAtTime(3200, at + 0.9)
  const noiseLevel = ac.createGain()
  noiseLevel.gain.value = 0.11
  whoosh.connect(band).connect(noiseLevel).connect(env)

  const tone = ac.createOscillator()
  tone.type = 'triangle'
  tone.frequency.setValueAtTime(noteHz(-5), at)
  tone.frequency.exponentialRampToValueAtTime(noteHz(0), at + 0.9)
  const toneLevel = ac.createGain()
  toneLevel.gain.value = 0.05
  tone.connect(toneLevel).connect(env)

  whoosh.start(at)
  tone.start(at)
  const end = at + 1
  whoosh.stop(end)
  tone.stop(end)
  let stopped = false
  return () => {
    if (stopped || !ctx) return
    stopped = true
    const now = ctx.currentTime
    if (now >= end) return
    env.gain.cancelScheduledValues(now)
    env.gain.setValueAtTime(env.gain.value, now)
    env.gain.linearRampToValueAtTime(0, now + 0.04)
    whoosh.stop(now + 0.05)
    tone.stop(now + 0.05)
  }
}

/** The category drops after Start: a quick whoosh up into a bright open fifth. */
export function playReveal(): void {
  hiss(0, { dur: 0.22, gain: 0.08, type: 'bandpass', freq: 600, to: 4000, q: 2, attack: 0.15 })
  pluck(noteHz(5), 0.18, { gain: 0.3, dur: 0.9, bright: 0.8, pan: -0.25, wet: 1.2 })
  pluck(noteHz(8), 0.2, { gain: 0.26, dur: 0.9, bright: 0.8, pan: 0.25, wet: 1.2 })
}

/**
 * A guess landed, like a carnival strength tester: the notes climb from #1's
 * up to the guess's row and strike there, so a high guess climbs longer and
 * hits brighter, and #100 rings the bell. On the dot adds a sparkle; a dotted
 * #100 then runs the scale again with the bottom row's bounce. Misses get the
 * bwomp with the field's shake. A rare find gets a last sparkle with its label.
 */
export function playGuess(guess: Pick<GuessResult, 'outcome' | 'rank'>, opts: { rare?: boolean } = {}): void {
  const rank = hitRank(guess)
  if (rank === null) {
    bwomp(0.2, guess.outcome === 'duplicate' ? 0.14 : 0.2)
    buzz(18)
    return
  }
  const step = stepForRank(rank)
  const pan = panFor(rank)
  for (let s = 0; s < step; s++) {
    pluck(noteHz(s), s * CLIMB_STEP, { gain: 0.1 + s * 0.012, dur: 0.2, bright: 0.35 + s * 0.05, pan: pan * (s / Math.max(1, step)), wet: 0.3 })
  }
  const land = step * CLIMB_STEP
  buzz(8)

  if (rank === 100) {
    bell(land, pan)
    pluck(noteHz(10), land, { gain: 0.35, dur: 1.2, bright: 1, pan, wet: 1.3 })
    // The bottom row hops 350ms after the landing, 70ms apart (Board, .row-hop).
    for (let col = 0; col < 9; col++) {
      pluck(noteHz(col + 1), 0.35 + col * 0.07, { gain: 0.26, dur: 0.45, bright: 0.7 + col * 0.03, pan: ((col - 4.5) / 4.5) * 0.6, wet: 0.9 })
    }
    const top = 0.35 + 9 * 0.07
    bell(top, 0.6)
    ;[5, 7, 8, 10].forEach((s, i) => pluck(noteHz(s), top + 0.02 + i * 0.03, { gain: 0.18, dur: 1.6, bright: 0.9, pan: (i - 1.5) * 0.3, wet: 1.4 }))
    hiss(top, { dur: 0.6, gain: 0.05, type: 'highpass', freq: 6000, attack: 0.02, wet: 1.2 })
    buzz([10, 60, 10, 60, 10, 60, 30])
  } else {
    const famous = rank < 25
    pluck(noteHz(step), land, {
      gain: famous ? 0.38 : 0.5,
      dur: famous ? 0.35 : 0.9,
      bright: famous ? 0.12 : 0.5 + step * 0.05,
      pan,
      wet: famous ? 0.3 : 1,
    })
    if (rank >= ON_THE_DOT) sparkle(land + 0.12)
  }
  if (opts.rare) sparkle(0.85, [12, 13, 14])
}

/** The clock's last seconds: a soft wood-block tick each second, a touch higher on the last. */
export function playClockTick(secondsLeft: number): void {
  const last = secondsLeft <= 1
  pluck(last ? 1320 : 990, 0, { gain: 0.1, dur: 0.08, bright: 0.3, wet: 0.2 })
  hiss(0, { dur: 0.02, gain: 0.05, type: 'highpass', freq: 2500, wet: 0 })
}

/** "Psst…": the hint arrives. A breath, then a playful three-note "here you go". */
export function playHint(): void {
  hiss(0, { dur: 0.26, gain: 0.08, type: 'bandpass', freq: 3600, q: 1.4, attack: 0.05, pan: -0.3 })
  pluck(noteHz(6), 0.22, { gain: 0.2, dur: 0.4, bright: 0.8, pan: -0.3, wet: 0.9 })
  pluck(noteHz(8), 0.3, { gain: 0.2, dur: 0.4, bright: 0.8, pan: 0, wet: 0.9 })
  pluck(noteHz(11), 0.38, { gain: 0.18, dur: 0.7, bright: 1, pan: 0.3, wet: 1.2 })
}

/** Results: your four guesses replayed as a tune, then a closing chord for the day. */
export function playResults(guesses: readonly Pick<GuessResult, 'outcome' | 'rank'>[], score: number): void {
  const gap = 0.18
  guesses.forEach((g, i) => {
    const rank = hitRank(g)
    if (rank === null) bwomp(i * gap, 0.1)
    else pluck(noteHz(stepForRank(rank)), i * gap, { gain: 0.36, dur: 0.6, bright: 0.6, pan: panFor(rank), wet: 1 })
  })
  const at = guesses.length * gap + 0.12
  const chord = closingChord(score, guesses)
  chord.forEach((s, i) => pluck(noteHz(s), at + i * 0.05, { gain: 0.24, dur: 1.6, bright: 0.85, pan: (i - (chord.length - 1) / 2) * 0.3, wet: 1.3 }))
  if (chord.includes(10)) bell(at + chord.length * 0.05)
}

/** Share copied: a tiny bright click. */
export function playCopied(): void {
  hiss(0, { dur: 0.015, gain: 0.05, type: 'highpass', freq: 4000, wet: 0 })
  pluck(noteHz(12), 0, { gain: 0.12, dur: 0.25, bright: 1, wet: 0.8 })
}
