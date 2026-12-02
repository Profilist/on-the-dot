/**
 * The anchor clue shown with the category at Start ("#100 has 4.2M followers").
 * Pure: no Deno or database access, so vitest can import it.
 */
import type { MetricFormat } from './contracts.ts'

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
const compactUsd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
})
const grouped = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })

/**
 * A metric value as players read it: 4.2M, $2.8B, 1,234,567, 1994.
 * Null for metricFormat 'none' or a missing / non-finite value.
 */
export function formatMetric(value: number | null, format: MetricFormat): string | null {
  if (value === null || !Number.isFinite(value)) return null
  switch (format) {
    case 'compact':
      return compact.format(value)
    case 'currency_usd':
      return compactUsd.format(value)
    case 'count':
      return grouped.format(value)
    case 'year':
      return String(Math.trunc(value))
    case 'none':
      return null
  }
}

/** Used only when a list has no clue and no number (the importer refuses that). */
export const FALLBACK_ANCHOR_CLUE = 'No number for this list: trust your gut for #100.'

/**
 * The clue rendered from #100's metric:
 * - compact / currency / count: "#100 has 4.2M followers" ("#100 has 4.2M" with no label);
 * - year: "#100's release year is 1994" ("#100 is from 1994" with no label).
 * Null when there is nothing to render from.
 */
export function renderAnchorClue(
  value: number | null,
  metricLabel: string | null,
  format: MetricFormat,
): string | null {
  const shown = formatMetric(value, format)
  if (shown === null) return null
  const label = metricLabel?.trim() || null
  if (format === 'year') return label ? `#100's ${label} is ${shown}` : `#100 is from ${shown}`
  return label ? `#100 has ${shown} ${label}` : `#100 has ${shown}`
}

/** The item the clue is about: the lowest-placed one, preferring one with a number (ties at 100: any). */
export function pickAnchorItem<T extends { rank: number; metricValue: number | null }>(
  items: readonly T[],
): T | null {
  let best: T | null = null
  for (const item of items) {
    if (
      best === null ||
      item.rank > best.rank ||
      (item.rank === best.rank && best.metricValue === null && item.metricValue !== null)
    ) {
      best = item
    }
  }
  return best
}

/**
 * Which clue to show, in order: the day's override (daily_puzzles.anchor_clue),
 * the snapshot's own clue (snapshots.anchor_clue), one rendered from #100's
 * metric, then a generic fallback.
 */
export function resolveAnchorClue(opts: {
  puzzleClue: string | null
  snapshotClue: string | null
  items: ReadonlyArray<{ rank: number; metricValue: number | null }>
  metricLabel: string | null
  metricFormat: MetricFormat
}): string {
  const given = opts.puzzleClue?.trim() || opts.snapshotClue?.trim()
  if (given) return given
  const anchor = pickAnchorItem(opts.items)
  return (
    (anchor && renderAnchorClue(anchor.metricValue, opts.metricLabel, opts.metricFormat)) ??
    FALLBACK_ANCHOR_CLUE
  )
}
