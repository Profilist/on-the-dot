/**
 * Every sound in the game, one button each, for tuning by ear.
 * Dev builds only: open /#sounds.
 */
import type { ReactNode } from 'react'
import type { GuessResult } from '../../../supabase/functions/_shared/contracts.ts'
import { heatColor } from '../../lib/score'
import { noteHz, playClockTick, playCopied, playGuess, playHint, playNudge, playResults, playReveal, startRiser, stepForRank, unlockAudio } from '../../lib/sfx'

type Judged = Pick<GuessResult, 'outcome' | 'rank'>
const hit = (rank: number): Judged => ({ outcome: 'hit', rank })
const miss: Judged = { outcome: 'miss', rank: null }
const score = (gs: Judged[]) => gs.reduce((s, g) => s + (g.outcome === 'hit' && g.rank ? g.rank : 0), 0)

const GAMES: Array<[string, Judged[]]> = [
  ['Dotted day', [hit(100), hit(92), hit(40), miss]],
  ['On the dot day', [hit(95), hit(93), hit(91), hit(97)]],
  ['Warm day', [hit(60), hit(55), hit(71), hit(48)]],
  ['Rough day', [hit(3), miss, miss, hit(12)]],
]

export default function SoundBoard() {
  const go = (fn: () => void) => () => {
    unlockAudio()
    // Give a fresh audio context a moment to start.
    window.setTimeout(fn, 40)
  }

  return (
    <main className="mx-auto flex max-w-[34rem] flex-col gap-7 px-4 py-8">
      <header>
        <p className="text-[13px] text-mute">Dev only</p>
        <h1 className="text-[2rem] font-extrabold leading-tight tracking-[-0.02em]">Sound board</h1>
        <p className="mt-1 text-[15px] text-mute">
          Right always plays the same phrase — the row's note, its fifth, its octave, over a soft bloom — transposed to the row you hit and
          opened up the closer you got. One octave of G major pentatonic per five rows, low at #1, the chime at #100.
        </p>
      </header>

      <Section title="A guess is on its way">
        <Pad onClick={go(() => { const stop = startRiser(); window.setTimeout(stop, 280) })}>Swoop, fast answer (280ms)</Pad>
        <Pad onClick={go(() => { const stop = startRiser(); window.setTimeout(() => { stop(); playGuess(hit(95)) }, 450) })}>
          Swoop → lands #95
        </Pad>
        <Pad onClick={go(() => { const stop = startRiser(); window.setTimeout(() => { stop(); playGuess(hit(100)) }, 450) })}>
          Swoop → dotted #100
        </Pad>
      </Section>

      <Section title="A guess lands">
        {[3, 20, 35, 55, 70, 85, 93, 100].map(r => (
          <Pad key={r} onClick={go(() => playGuess(hit(r)))} dot={heatColor(r)}>
            #{r}
            <small>{Math.round(noteHz(stepForRank(r)))} Hz</small>
          </Pad>
        ))}
        <Pad onClick={go(() => playGuess(hit(94), { rare: true }))} dot={heatColor(94)}>
          #94 + rare dot
        </Pad>
      </Section>

      <Section title="No score">
        <Pad onClick={go(() => playGuess(miss))}>Off the board</Pad>
        <Pad onClick={go(() => playGuess({ outcome: 'duplicate', rank: null }))}>Already on the board</Pad>
        <Pad onClick={go(() => playGuess({ outcome: 'timeout', rank: null }))}>Time's up</Pad>
        <Pad onClick={go(playNudge)}>Repeat, turned away</Pad>
      </Section>

      <Section title="Moments">
        <Pad onClick={go(playReveal)}>Category reveal</Pad>
        <Pad onClick={go(() => [5, 4, 3, 2, 1].forEach((s, i) => window.setTimeout(() => playClockTick(s), i * 1000)))}>
          Clock: last 5 seconds
        </Pad>
        <Pad onClick={go(playHint)}>Want a hint? → Psst…</Pad>
        <Pad onClick={go(playCopied)}>Share copied</Pad>
      </Section>

      <Section title="Results: your Dot's tune">
        {GAMES.map(([name, gs]) => (
          <Pad key={name} onClick={go(() => playResults(gs, score(gs)))}>
            {name}
            <small>{gs.map(g => (g.rank ? `#${g.rank}` : '✕')).join(' ')}</small>
          </Pad>
        ))}
      </Section>
    </main>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="border-b border-line pb-1.5 text-[13px] font-semibold uppercase tracking-[0.06em] text-mute">{title}</h2>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">{children}</div>
    </section>
  )
}

function Pad({ onClick, dot, children }: { onClick: () => void; dot?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-14 items-center gap-2.5 rounded-xl border border-line bg-paper px-3.5 py-2.5 text-left text-[15px] font-semibold transition-colors hover:bg-soft active:bg-soft [&_small]:block [&_small]:font-tech-mono [&_small]:text-[12px] [&_small]:font-normal [&_small]:text-mute"
    >
      {dot && <span className="h-3.5 w-3.5 flex-none rounded-full" style={{ background: dot }} />}
      <span>{children}</span>
    </button>
  )
}
