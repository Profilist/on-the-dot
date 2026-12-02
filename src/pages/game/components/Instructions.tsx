import type { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { EASE, T_IN, stagger } from '../../../lib/motion'
import { MAX_GUESSES } from '../../../lib/score'

interface InstructionsProps {
  category: string
}

export function Instructions({ category }: InstructionsProps) {
  const rows: [string, ReactNode][] = [
    ['aim', <>name {category.toLowerCase()} in the top 100, as close to <Num>#100</Num> as you can.</>],
    ['guesses', <>you get {MAX_GUESSES}. each one lands on the board at its rank.</>],
    ['score', <>your score is the ranks added up. <Num>#100</Num>, <Num>#99</Num>, <Num>#98</Num>, <Num>#97</Num> is a perfect game.</>],
    [
      'on the dot',
      <>
        anything from <Num>#90</Num> up is on the dot{' '}
        <span className="relative -top-px ml-0.5 inline-block h-2.5 w-2.5 rounded-full bg-dot align-middle" />
      </>,
    ],
  ]

  return (
    <section aria-label="How to play" className="w-full">
      <dl className="flex flex-col">
        {rows.map(([label, body], i) => (
          <motion.div
            key={label}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: T_IN, ease: EASE, delay: stagger(i) }}
            className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-4 border-b border-line py-3 sm:grid-cols-[6.5rem_minmax(0,1fr)]"
          >
            <dt className="text-mute">{label}</dt>
            <dd>{body}</dd>
          </motion.div>
        ))}
      </dl>
      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: T_IN, ease: EASE, delay: stagger(rows.length) }}
        className="pt-3 text-sm text-mute"
      >
        follow us on{' '}
        <a className="link" href="https://x.com/larrisx" target="_blank" rel="noopener noreferrer">
          x
        </a>{' '}
        and{' '}
        <a className="link" href="https://www.linkedin.com/in/dnlwu" target="_blank" rel="noopener noreferrer">
          linkedin
        </a>{' '}
        for new categories.
      </motion.p>
    </section>
  )
}

function Num({ children }: { children: ReactNode }) {
  return <span className="font-tech-mono tabular">{children}</span>
}
