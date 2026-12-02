import { motion, useReducedMotion } from 'framer-motion'
import { useId } from 'react'
import { badgeTier, BOARD_COLS, constellation, constellationPoints, constellationStrokes, fitToFace } from '../../../lib/constellation'
import { EASE } from '../../../lib/motion'
import { isOnTheDot } from '../../../lib/score'

/** The brush's full width, in cells: a hair under a fifth of a dot's spacing. */
const BRUSH = 0.17
/** The token's brush, on a 10-unit face: thick, settling fast and staying thick to a sharp tip. */
const BADGE_BRUSH = 1.15
const BADGE_FACE = 10
const BADGE_EXTENT = 5

/**
 * The strokes of your constellation, laid over the board's dot grid: one
 * brush stroke per step, in the order played, in ink. The grid is square, so
 * cell units map straight onto it and every stroke runs centre to centre.
 * On arrival the strokes are revealed along their own path, like a brush
 * moving, by a mask whose stroke draws in.
 */
export function ConstellationLines({ ranks, draw = false, delay = 0.5 }: { ranks: readonly (number | null)[]; draw?: boolean; delay?: number }) {
  const reduce = useReducedMotion()
  const id = useId()
  const stars = constellation(ranks)
  if (stars.length < 2) return null
  const animate = draw && !reduce
  const strokes = constellationStrokes(stars, BRUSH)
  return (
    <svg aria-hidden viewBox={`0 0 ${BOARD_COLS} ${BOARD_COLS}`} className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
      {animate && (
        <defs>
          <mask id={id} maskUnits="userSpaceOnUse" x={-1} y={-1} width={BOARD_COLS + 2} height={BOARD_COLS + 2}>
            <motion.polyline
              points={constellationPoints(stars)}
              fill="none"
              stroke="#fff"
              strokeWidth={BRUSH * 2}
              strokeLinejoin="round"
              strokeLinecap="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.7 + 0.35 * strokes.length, ease: EASE, delay }}
            />
          </mask>
        </defs>
      )}
      <g fill="var(--color-ink)" fillOpacity={0.88} mask={animate ? `url(#${id})` : undefined}>
        {strokes.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
    </svg>
  )
}

const COIN_PALETTE = {
  red: { face: '#d93838', rim: '#92171c', edge: '#741118', inlay: '#ed7770' },
  gold: { face: '#f8f1e1', rim: '#a07a37', edge: '#79602f', inlay: '#d2b57d' },
  yellow: { face: '#fff8da', rim: '#dbad2d', edge: '#947118', inlay: '#ebce6e' },
  grey: { face: '#f0efeb', rim: '#a6a59e', edge: '#73736d', inlay: '#ceccc3' },
}

/** Flat layers give the coin a raised rim and a visible edge at the bottom. */
export function Badge({ ranks, score, label }: { ranks: readonly (number | null)[]; score: number; label: string }) {
  const stars = fitToFace(constellation(ranks), BADGE_FACE, BADGE_EXTENT)
  const onDot = ranks.some(isOnTheDot)
  const tier = badgeTier(score)
  const { face, rim, edge, inlay } = COIN_PALETTE[tier]
  const ink = tier === 'red'
    ? (onDot ? '#51060b' : '#fff5e9')
    : (onDot ? '#b71e24' : 'var(--color-ink)')

  return (
    <svg
      role="img"
      aria-label={`${label}, ${tier} badge${onDot ? ', on the dot' : ''}`}
      viewBox={`0 0 ${BADGE_FACE} ${BADGE_FACE}`}
      className="block aspect-square w-full"
    >
      <circle cx="5" cy="5.2" r="4.55" fill={edge} />
      <circle cx="5" cy="4.8" r="4.55" fill={rim} />
      <circle cx="5" cy="4.8" r="4.27" fill={face} />
      <circle cx="5" cy="4.8" r="3.93" fill="none" stroke={inlay} strokeWidth="0.13" />
      <g fill={ink} transform="translate(0 -.2)">
        {constellationStrokes(stars, BADGE_BRUSH, { taper: 0.5, entry: 0.08 }).map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
    </svg>
  )
}
