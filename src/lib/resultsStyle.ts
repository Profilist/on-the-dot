/**
 * The results page's frame, shared so the daily and Unlimited pages cannot
 * drift apart: a label-and-content row under a rule, its label, and the plain
 * text buttons that sit beside the score.
 */

/** One section of the page: its label in the left column, its content in the right. */
export const ROW = 'grid gap-y-3 border-t border-line py-5 sm:grid-cols-[6rem_minmax(0,1fr)] sm:gap-x-6 sm:py-6'

/** A section's label. */
export const LABEL = 'font-tech-mono text-sm text-mute'

/** Share, save, play again: actions that read as text, not as buttons. */
export const RESULT_ACTION = 'inline-flex min-h-10 items-center gap-1.5 text-[13px] font-semibold text-ink underline-offset-4 hover:underline'

/** The strip that heads the page, above its heavy rule. */
export const STRIP = 'flex items-baseline justify-between gap-3 border-b-[3px] border-ink pb-1.5 text-[11px] font-bold uppercase tracking-[0.2em]'
