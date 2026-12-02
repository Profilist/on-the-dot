/**
 * A hit's number, written the way the anchor clue writes #100's
 * ("#100 has 4.2M followers" → "#73 · 6.8M followers").
 */
import { formatMetric } from '../../supabase/functions/_shared/anchor.ts'
import type { CategoryInfo } from '../../supabase/functions/_shared/contracts.ts'

export { formatMetric }

type MetricCategory = Pick<CategoryInfo, 'metricLabel' | 'metricFormat'>

/** "6.8M followers", "$2.8B", "release year 1994". Null when the list has no number. */
export function metricText(value: number | null, category: MetricCategory): string | null {
  const shown = formatMetric(value, category.metricFormat)
  if (shown === null) return null
  const label = category.metricLabel?.trim() || null
  if (!label) return shown
  return category.metricFormat === 'year' ? `${label} ${shown}` : `${shown} ${label}`
}

/** "#73 · 6.8M followers", or just "#73" when the list has no number. */
export function hitLine(rank: number, value: number | null, category: MetricCategory): string {
  const text = metricText(value, category)
  return text ? `#${rank} · ${text}` : `#${rank}`
}

/** "4%", "0.4%", "<0.1%" for a crowd share (0–100). */
export function formatPercent(p: number): string {
  if (p <= 0) return '0%'
  if (p < 0.1) return '<0.1%'
  if (p < 10) return `${Math.round(p * 10) / 10}%`
  return `${Math.round(p)}%`
}
