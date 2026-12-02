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
let out: GainNode | null = null
let noiseBuffer: AudioBuffer | null = null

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
      const comp = ctx.createDynamicsCompressor()
      comp.threshold.value = -18
      comp.ratio.value = 4
      out = ctx.createGain()
      out.gain.value = 0.35
      out.connect(comp).connect(ctx.destination)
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
function live(): { ac: AudioContext; dest: GainNode } | null {
  if (!enabled || !ctx || !out) return null
  if (ctx.state !== 'running') {
    void ctx.resume()
    return null
  }
  return { ac: ctx, dest: out }
}

// ---------------------------------------------------------------------------
// Voices
// ---------------------------------------------------------------------------

/** A partial: frequency ratio, level, and decay as a share of the note's length. */
type Partial = [ratio: number, level: number, decay: number]

/** A struck note: a few sine partials through a soft low-pass, quick attack, ringing decay. */
function strike(
  freq: number,
  delay: number,
  opts: { gain?: number; dur?: number; partials?: Partial[]; cutoff?: number } = {},
): void {
  const a = live()
  if (!a) return
  const { ac, dest } = a
  const at = ac.currentTime + delay
  const dur = opts.dur ?? 0.55
  const filter = ac.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = opts.cutoff ?? 5000
  filter.connect(dest)
  // A marimba's woody second partial sits near 4x; it fades fast, which reads as the strike.
  for (const [ratio, level, decay] of opts.partials ?? [[1, 1, 1], [3.93, 0.12, 0.22]]) {
    const osc = ac.createOscillator()
    osc.frequency.value = freq * ratio
    const env = ac.createGain()
    const peak = (opts.gain ?? 0.5) * level
    env.gain.setValueAtTime(0, at)
    env.gain.linearRampToValueAtTime(peak, at + 0.004)
    env.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(0.05, dur * decay))
    osc.connect(env).connect(filter)
    osc.start(at)
    osc.stop(at + dur + 0.05)
  }
}

/** Filtered white noise, for breaths and clicks. */
function hiss(
  delay: number,
  opts: { dur: number; gain: number; type: BiquadFilterType; freq: number; q?: number; attack?: number },
): void {
  const a = live()
  if (!a) return
  const { ac, dest } = a
  if (!noiseBuffer) {
    noiseBuffer = ac.createBuffer(1, ac.sampleRate, ac.sampleRate)
    const data = noiseBuffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  const at = ac.currentTime + delay
  const src = ac.createBufferSource()
  src.buffer = noiseBuffer
  const filter = ac.createBiquadFilter()
  filter.type = opts.type
  filter.frequency.value = opts.freq
  filter.Q.value = opts.q ?? 0.8
  const env = ac.createGain()
  env.gain.setValueAtTime(0, at)
  env.gain.linearRampToValueAtTime(opts.gain, at + (opts.attack ?? 0.003))
  env.gain.exponentialRampToValueAtTime(0.0001, at + opts.dur)
  src.connect(filter).connect(env).connect(dest)
  src.start(at)
  src.stop(at + opts.dur + 0.02)
}

/** A pitch that slides, for the "thup" and the "pop". */
function glide(
  from: number,
  to: number,
  delay: number,
  opts: { dur: number; gain: number; type?: OscillatorType; cutoff?: number },
): void {
  const a = live()
  if (!a) return
  const { ac, dest } = a
  const at = ac.currentTime + delay
  const osc = ac.createOscillator()
  osc.type = opts.type ?? 'sine'
  osc.frequency.setValueAtTime(from, at)
  osc.frequency.exponentialRampToValueAtTime(to, at + opts.dur * 0.7)
  const filter = ac.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = opts.cutoff ?? 4000
  const env = ac.createGain()
  env.gain.setValueAtTime(0, at)
  env.gain.linearRampToValueAtTime(opts.gain, at + 0.006)
  env.gain.exponentialRampToValueAtTime(0.0001, at + opts.dur)
  osc.connect(filter).connect(env).connect(dest)
  osc.start(at)
  osc.stop(at + opts.dur + 0.02)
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

/** The note for a rank: its row's pitch, a little duller for the famous picks. */
function rankNote(rank: number, delay = 0, gain = 0.5): void {
  const famous = rank < 25
  strike(noteHz(stepForRank(rank)), delay, {
    gain,
    dur: famous ? 0.4 : 0.6,
    cutoff: famous ? 1800 : 5000,
  })
}

/** A few faint high notes, like light catching. */
function sparkle(delay: number, steps = [11, 13]): void {
  steps.forEach((s, i) => strike(noteHz(s), delay + i * 0.06, { gain: 0.07, dur: 0.3, partials: [[1, 1, 1]] }))
}

/** #100's bell: inharmonic partials and a long ring. */
function bell(delay: number): void {
  strike(noteHz(10), delay, {
    gain: 0.45,
    dur: 1.6,
    partials: [
      [1, 1, 1],
      [2.76, 0.22, 0.5],
      [5.4, 0.08, 0.3],
    ],
  })
}

/** Off the board, a repeat, or time's up: a soft muted "thup", never a buzzer. */
function thup(delay: number, gain = 0.22): void {
  glide(240, 130, delay, { dur: 0.16, gain, type: 'triangle', cutoff: 700 })
  hiss(delay, { dur: 0.05, gain: gain * 0.35, type: 'lowpass', freq: 700 })
}

/** The category appears after Start. */
export function playReveal(): void {
  glide(520, 880, 0, { dur: 0.13, gain: 0.12 })
  hiss(0, { dur: 0.012, gain: 0.03, type: 'highpass', freq: 3000 })
}

/**
 * A guess landed. Hits play their row's note as the dot pops in; on the dot
 * adds a sparkle with its toast; a dotted #100 climbs the whole scale, one
 * note per bounce of the bottom row, and rings the bell. Misses get the thup
 * with the field's shake. A rare find gets a last sparkle with its label.
 */
export function playGuess(guess: Pick<GuessResult, 'outcome' | 'rank'>, opts: { rare?: boolean } = {}): void {
  const rank = hitRank(guess)
  if (rank === null) {
    thup(0.2, guess.outcome === 'duplicate' ? 0.15 : 0.22)
    buzz(18)
    return
  }
  rankNote(rank)
  buzz(8)
  if (rank === 100) {
    // The bottom row hops 350ms after the landing, 70ms apart (Board, .row-hop).
    for (let col = 0; col < 9; col++) strike(noteHz(col + 1), 0.35 + col * 0.07, { gain: 0.3, dur: 0.35 })
    bell(0.35 + 9 * 0.07)
    buzz([10, 60, 10, 60, 10, 60, 30])
  } else if (rank >= ON_THE_DOT) {
    sparkle(0.25)
  }
  if (opts.rare) sparkle(0.85, [12, 13, 14])
}

/** "Psst…": the hint arrives. A breath, then two soft notes. */
export function playHint(): void {
  hiss(0, { dur: 0.24, gain: 0.07, type: 'bandpass', freq: 3200, q: 1.2, attack: 0.04 })
  strike(noteHz(6), 0.22, { gain: 0.14, dur: 0.3 })
  strike(noteHz(8), 0.31, { gain: 0.14, dur: 0.4 })
}

/** Results: your four guesses replayed as a tune, then a closing chord for the day. */
export function playResults(guesses: readonly Pick<GuessResult, 'outcome' | 'rank'>[], score: number): void {
  const gap = 0.17
  guesses.forEach((g, i) => {
    const rank = hitRank(g)
    if (rank === null) thup(i * gap, 0.12)
    else rankNote(rank, i * gap, 0.38)
  })
  const at = guesses.length * gap + 0.12
  closingChord(score, guesses).forEach((s, i) => strike(noteHz(s), at + i * 0.05, { gain: 0.22, dur: 1.1 }))
}

/** Share copied: a tiny click. */
export function playCopied(): void {
  hiss(0, { dur: 0.015, gain: 0.05, type: 'highpass', freq: 4000 })
  strike(1760, 0, { gain: 0.05, dur: 0.06, partials: [[1, 1, 1]] })
}
