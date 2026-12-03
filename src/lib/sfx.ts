/**
 * On the Dot's sound: a quiet layer over what the screen already shows.
 *
 * The board is an instrument. Each of its ten rows is one note of a G major
 * pentatonic scale, low at the top (#1–10) and rising toward the target, and
 * #100 is the G two octaves above the first row. Closer sounds higher and
 * brighter, and because the scale is pentatonic, any four guesses make a
 * pleasant little tune ("your Dot's tune", replayed on the results).
 *
 * The palette is a toy one: a music box. Sines with a soft knock of triangle,
 * short decays, a breath of air and nothing else. No detuning, no resonance,
 * no echo, no noise sweeps, no long tails — those are what make a cue sound
 * eerie instead of cute, so this file deliberately has none of them.
 *
 * Everything is synthesised with Web Audio: no files to load, exact pitches.
 * Rules this follows:
 * - Sound only ever repeats what is on screen; nothing depends on hearing it.
 * - Silence while the player thinks: no typing, button or timer sounds.
 * - Every cue is short. Nothing rings for longer than about a second.
 * - Off until the player turns it on, and then remembered per device. On iPhone, Web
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
    // Off unless this device has said yes: nobody should be played a sound
    // they did not ask for on their first visit.
    return localStorage.getItem(SOUND_KEY) === 'on'
  } catch {
    return false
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
/** Dry mix, into a soft top end and a gentle limiter. */
let out: GainNode | null = null
/** A send to the short room: the breath of air around each note. */
let airSend: GainNode | null = null

/** A small, quick room, as a reverb impulse. Short on purpose: long tails sound eerie. */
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
  limiter.threshold.value = -16
  limiter.knee.value = 10
  limiter.ratio.value = 2.5
  limiter.attack.value = 0.005
  limiter.release.value = 0.25
  limiter.connect(ac.destination)

  // Takes the glassy edge off the top without making anything sound muffled.
  const soften = ac.createBiquadFilter()
  soften.type = 'lowpass'
  soften.frequency.value = 7800
  soften.Q.value = 0.0001
  soften.connect(limiter)

  out = ac.createGain()
  out.gain.value = 0.5
  out.connect(soften)

  const room = ac.createConvolver()
  room.buffer = roomImpulse(ac, 0.3, 3)
  airSend = ac.createGain()
  airSend.gain.value = 0.14
  airSend.connect(room).connect(out)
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

/** Where a voice plays: panned left–right, dry into the mix plus `air` into the room. */
function bus(ac: AudioContext, pan = 0, air = 1): AudioNode {
  const panner = ac.createStereoPanner()
  panner.pan.value = Math.max(-1, Math.min(1, pan))
  panner.connect(out!)
  if (air > 0) {
    const send = ac.createGain()
    send.gain.value = air
    panner.connect(send)
    send.connect(airSend!)
  }
  return panner
}

// ---------------------------------------------------------------------------
// Voices
// ---------------------------------------------------------------------------

interface NoteOpts {
  gain?: number
  dur?: number
  /** 0 soft and woody … 1 bright and glassy: how much octave sits on top. */
  bright?: number
  pan?: number
  air?: number
}

/**
 * One note of the music box: a sine, a quieter sine an octave up for sparkle,
 * and a touch of triangle for the knock of the hammer. A plain low-pass with
 * no resonance keeps it round, and a 12ms attack means it taps, never clicks.
 */
function note(freq: number, delay: number, opts: NoteOpts = {}): void {
  const ac = live()
  if (!ac) return
  const at = ac.currentTime + delay
  const dur = opts.dur ?? 0.38
  const bright = opts.bright ?? 0.5
  const gain = opts.gain ?? 0.34

  const filter = ac.createBiquadFilter()
  filter.type = 'lowpass'
  filter.Q.value = 0.6
  filter.frequency.setValueAtTime(Math.min(9000, freq * (4 + 4 * bright)), at)
  filter.frequency.exponentialRampToValueAtTime(Math.min(9000, freq * 2.2), at + dur * 0.7)
  const env = ac.createGain()
  env.gain.setValueAtTime(0, at)
  env.gain.linearRampToValueAtTime(gain, at + 0.012)
  env.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  filter.connect(env).connect(bus(ac, opts.pan, opts.air))

  const layers: Array<[OscillatorType, number, number]> = [
    ['sine', 1, 1],
    ['sine', 2, 0.1 + 0.16 * bright],
    ['triangle', 1, 0.12],
  ]
  for (const [type, ratio, level] of layers) {
    const osc = ac.createOscillator()
    osc.type = type
    osc.frequency.value = freq * ratio
    const g = ac.createGain()
    g.gain.value = level
    osc.connect(g).connect(filter)
    osc.start(at)
    osc.stop(at + dur + 0.05)
  }
}

/** #100's chime: harmonic partials, so it reads as a happy ting rather than a gong. */
function chime(delay: number, pan = 0, gain = 1): void {
  const ac = live()
  if (!ac) return
  const at = ac.currentTime + delay
  const freq = noteHz(10)
  const dest = bus(ac, pan, 1.1)
  const partials: Array<[number, number, number]> = [
    [1, 0.42 * gain, 0.85],
    [2, 0.14 * gain, 0.6],
    [3, 0.05 * gain, 0.4],
  ]
  for (const [ratio, level, decay] of partials) {
    const osc = ac.createOscillator()
    osc.frequency.value = freq * ratio
    const env = ac.createGain()
    env.gain.setValueAtTime(0, at)
    env.gain.linearRampToValueAtTime(level, at + 0.008)
    env.gain.exponentialRampToValueAtTime(0.0001, at + decay)
    osc.connect(env).connect(dest)
    osc.start(at)
    osc.stop(at + decay + 0.05)
  }
}

/**
 * Nothing scored: a soft two-note "whoops" stepping down, B4 to G4.
 * Gentle and a little sorry for itself. Never a buzzer.
 */
function whoops(delay: number, gain = 0.2): void {
  note(noteHz(2), delay, { gain, dur: 0.17, bright: 0.1, air: 0.5 })
  note(noteHz(0), delay + 0.11, { gain: gain * 0.95, dur: 0.3, bright: 0.05, air: 0.6 })
}

/**
 * The pillow under a reward: a round low-mid sine with a slow attack, so the
 * cue has body and weight without a sharp edge. Felt more than heard.
 */
function bloom(delay: number, freq: number, opts: { gain?: number; dur?: number; pan?: number } = {}): void {
  const ac = live()
  if (!ac) return
  const at = ac.currentTime + delay
  const dur = opts.dur ?? 0.5
  const gain = opts.gain ?? 0.2

  const env = ac.createGain()
  env.gain.setValueAtTime(0, at)
  env.gain.linearRampToValueAtTime(gain, at + 0.035)
  env.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  const soft = ac.createBiquadFilter()
  soft.type = 'lowpass'
  soft.frequency.value = 2400
  soft.Q.value = 0.0001
  soft.connect(env).connect(bus(ac, opts.pan, 0.5))

  for (const [ratio, level] of [[1, 1], [2, 0.18]] as const) {
    const osc = ac.createOscillator()
    osc.type = 'sine'
    osc.frequency.value = freq * ratio
    const g = ac.createGain()
    g.gain.value = level
    osc.connect(g).connect(soft)
    osc.start(at)
    osc.stop(at + dur + 0.05)
  }
}

/**
 * The reward: the row's note, then its fifth, then its octave, over a bloom.
 *
 * The shape is the same every time, so it becomes the sound of being right,
 * and it is transposed to the row you hit, so a closer guess is the same
 * phrase higher up. It resolves upward rather than stopping mid-rise: the
 * anticipation and the resolution are separate pleasures, and a rise that
 * never lands is the near-miss trick slot machines use. Not that.
 *
 * `lift` (0–1) opens it up as the guess gets closer: brighter, a touch louder.
 */
function reward(delay: number, step: number, pan: number, lift: number): void {
  const bright = 0.35 + 0.45 * lift
  // The top rows would run the phrase into a shrill octave, so its two upper
  // notes stop climbing there; nothing below #80 is affected.
  const fifth = Math.min(step + 3, 12)
  const octave = Math.min(step + 5, 14)
  bloom(delay, noteHz(step) / 2, { gain: 0.16 + 0.07 * lift, dur: 0.55, pan: pan * 0.4 })
  note(noteHz(step), delay, { gain: 0.34, dur: 0.42, bright, pan, air: 0.9 })
  note(noteHz(fifth), delay + 0.085, { gain: 0.26 + 0.04 * lift, dur: 0.4, bright, pan: pan * 0.7, air: 1 })
  note(noteHz(octave), delay + 0.17, { gain: 0.22 + 0.06 * lift, dur: 0.7, bright: Math.min(0.75, bright + 0.1), pan: pan * 0.4, air: 1.1 })
}

/** A couple of high, quiet notes, like light catching. */
function sparkle(delay: number, steps = [12, 14]): void {
  steps.forEach((s, i) => note(noteHz(s), delay + i * 0.07, { gain: 0.1, dur: 0.3, bright: 0.9, pan: i % 2 ? 0.35 : -0.35, air: 1.2 }))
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
  return ((col - 4.5) / 4.5) * 0.5
}

/** Seconds between the grace notes that lead into a landing. */
const CLIMB_STEP = 0.045

/** How many grace notes run up into a landing, at most. */
const CLIMB_NOTES = 2

/**
 * A guess is on its way: one soft swoop up a fifth, then silence while the
 * server answers. Returns a stop, called the moment the answer lands.
 */
export function startRiser(): () => void {
  const ac = live()
  if (!ac) return () => {}
  const at = ac.currentTime
  const dur = 0.34

  const osc = ac.createOscillator()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(noteHz(0), at)
  osc.frequency.exponentialRampToValueAtTime(noteHz(3), at + dur)
  const env = ac.createGain()
  env.gain.setValueAtTime(0, at)
  env.gain.linearRampToValueAtTime(0.1, at + 0.06)
  env.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  osc.connect(env).connect(bus(ac, 0, 0.6))

  osc.start(at)
  const end = at + dur + 0.05
  osc.stop(end)
  let stopped = false
  return () => {
    if (stopped || !ctx) return
    stopped = true
    const now = ctx.currentTime
    if (now >= end) return
    env.gain.cancelScheduledValues(now)
    env.gain.setValueAtTime(env.gain.value, now)
    env.gain.linearRampToValueAtTime(0, now + 0.05)
    osc.stop(now + 0.06)
  }
}

/** The category drops after Start: two soft notes opening a fifth. */
export function playReveal(): void {
  note(noteHz(5), 0, { gain: 0.26, dur: 0.45, bright: 0.5, pan: -0.2, air: 1 })
  note(noteHz(8), 0.1, { gain: 0.24, dur: 0.5, bright: 0.6, pan: 0.2, air: 1 })
}

/**
 * A guess landed. Right is always the same phrase — the row's note, its fifth,
 * its octave, over a bloom — transposed to the row you hit and opened up the
 * closer you got, so being right has one sound you come to know. #100 rings
 * the chime over it and runs the bottom row with its bounce; on the dot adds
 * a sparkle. Nothing scored gets the soft "whoops".
 */
export function playGuess(guess: Pick<GuessResult, 'outcome' | 'rank'>, opts: { rare?: boolean } = {}): void {
  const rank = hitRank(guess)
  if (rank === null) {
    whoops(0.2, guess.outcome === 'duplicate' ? 0.15 : 0.2)
    buzz(18)
    return
  }
  const step = stepForRank(rank)
  const pan = panFor(rank)
  const runUp = Math.min(CLIMB_NOTES, step)
  for (let i = 0; i < runUp; i++) {
    const s = step - runUp + i
    note(noteHz(s), i * CLIMB_STEP, { gain: 0.13, dur: 0.16, bright: 0.3, pan: pan * 0.5, air: 0.5 })
  }
  const land = runUp * CLIMB_STEP
  buzz(8)

  if (rank === 100) {
    chime(land, pan)
    reward(land, 10, pan, 1)
    // The bottom row hops 350ms after the landing, 70ms apart (Board, .row-hop).
    for (let col = 0; col < 9; col++) {
      note(noteHz(col + 1), 0.35 + col * 0.07, { gain: 0.17, dur: 0.3, bright: 0.5 + col * 0.03, pan: ((col - 4.5) / 4.5) * 0.5, air: 0.8 })
    }
    const top = 0.35 + 9 * 0.07
    ;[5, 7, 10].forEach((s, i) => note(noteHz(s), top + i * 0.035, { gain: 0.16, dur: 0.9, bright: 0.7, pan: (i - 1) * 0.25, air: 1.1 }))
    chime(top + 0.1, 0.4, 0.6)
    buzz([10, 60, 10, 60, 10, 60, 30])
  } else {
    // Closer guesses open the same phrase up; the famous picks get it muted.
    reward(land, step, pan, step / 9)
    if (rank >= ON_THE_DOT) sparkle(land + 0.3)
  }
  if (opts.rare) sparkle(0.8, [12, 13])
}

/** The clock's last seconds: a small round tick each second, a touch higher on the last. */
export function playClockTick(secondsLeft: number): void {
  const last = secondsLeft <= 1
  note(last ? 1320 : 990, 0, { gain: 0.08, dur: 0.07, bright: 0.2, air: 0.2 })
}

/** "Psst…": the hint arrives, as a playful three-note "here you go". */
export function playHint(): void {
  note(noteHz(6), 0, { gain: 0.17, dur: 0.22, bright: 0.5, pan: -0.25, air: 0.8 })
  note(noteHz(8), 0.075, { gain: 0.17, dur: 0.22, bright: 0.6, pan: 0, air: 0.8 })
  note(noteHz(11), 0.15, { gain: 0.16, dur: 0.5, bright: 0.8, pan: 0.25, air: 1 })
}

/** Results: your four guesses replayed as a tune, then a closing chord for the day. */
export function playResults(guesses: readonly Pick<GuessResult, 'outcome' | 'rank'>[], score: number): void {
  const gap = 0.2
  guesses.forEach((g, i) => {
    const rank = hitRank(g)
    if (rank === null) whoops(i * gap, 0.11)
    else note(noteHz(stepForRank(rank)), i * gap, { gain: 0.3, dur: 0.45, bright: 0.5, pan: panFor(rank), air: 1 })
  })
  const at = guesses.length * gap + 0.14
  const chord = closingChord(score, guesses)
  chord.forEach((s, i) => note(noteHz(s), at + i * 0.055, { gain: 0.2, dur: 1, bright: 0.65, pan: (i - (chord.length - 1) / 2) * 0.25, air: 1.1 }))
  if (chord.includes(10)) chime(at + chord.length * 0.055, 0, 0.7)
}

/**
 * A guess the field turned away (a repeat): one soft, level note. Not the
 * "whoops" — nothing was lost, so it only says "not that one".
 */
export function playNudge(): void {
  note(noteHz(1), 0, { gain: 0.14, dur: 0.22, bright: 0.1, air: 0.4 })
}

/** Share copied: two tiny notes hopping up. */
export function playCopied(): void {
  note(noteHz(10), 0, { gain: 0.1, dur: 0.14, bright: 0.8, air: 0.5 })
  note(noteHz(12), 0.065, { gain: 0.09, dur: 0.2, bright: 0.9, air: 0.7 })
}
