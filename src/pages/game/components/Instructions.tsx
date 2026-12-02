import type { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { EASE, stagger } from '../../../lib/motion'
import { MAX_GUESSES } from '../../../lib/score'

interface InstructionsProps {
  category: string
}

/** The full rules, as label/value rows. Lives in the help sheet. */
export function Instructions({ category }: InstructionsProps) {
  const rows: [string, ReactNode][] = [
    ['aim', <>name {category.toLowerCase()} in the top 100, as close to <Num>#100</Num> as you can.</>],
    ['guesses', <>you get {MAX_GUESSES}. each one lands on the board at its rank. misses land off it.</>],
    ['score', <>the ranks added up. <Num>#100</Num>, <Num>#99</Num>, <Num>#98</Num>, <Num>#97</Num> is a perfect <Num>394</Num>.</>],
    [
      'on the dot',
      <>
        <Num>#90</Num> and up{' '}
        <span className="relative -top-px ml-0.5 inline-block h-2 w-2 rounded-full bg-dot align-middle" />
      </>,
    ],
    ['hover', <>any dot to see how many other players guessed it.</>],
  ]

  return (
    <div>
      <dl className="flex flex-col">
        {rows.map(([label, body], i) => (
          <motion.div
            key={label}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: EASE, delay: 0.05 + stagger(i) / 2 }}
            className="grid grid-cols-[5.25rem_minmax(0,1fr)] gap-x-3 border-b border-line py-2.5 last:border-b-0"
          >
            <dt className="text-mute">{label}</dt>
            <dd>{body}</dd>
          </motion.div>
        ))}
      </dl>
      <p className="mt-2 border-t border-line pt-3 text-xs text-mute">
        © 2025 11213Labs ·{' '}
        <a className="link" href="https://x.com/larrisx" target="_blank" rel="noopener noreferrer">
          x
        </a>{' '}
        ·{' '}
        <a className="link" href="https://www.linkedin.com/in/dnlwu" target="_blank" rel="noopener noreferrer">
          linkedin
        </a>{' '}
        for new categories
      </p>
    </div>
  )
}

function Num({ children }: { children: ReactNode }) {
  return <span className="font-tech-mono tabular">{children}</span>
}
