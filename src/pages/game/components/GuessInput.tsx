import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'

interface GuessInputProps {
  /** Resolves true when the guess was taken (the field then clears). */
  onSubmit: (guess: string) => Promise<boolean>
  disabled?: boolean
  /** A guess is on its way: the field stays focused (so a phone keeps its keyboard) but can't be sent. */
  busy?: boolean
  placeholder?: string
  /** Changes with every guess the server records, so a timeout clears the field too. */
  round?: number
  /** Something small shown inside the field, before the send button (the clock). */
  adornment?: ReactNode
  /** The field was edited: clears whatever the last submit had to say about it. */
  onType?: () => void
}

/**
 * A plain text field. There is deliberately no autocomplete: any list of
 * names would hint at the answers, and remembering them is the game.
 */
export function GuessInput({
  onSubmit,
  disabled = false,
  busy = false,
  placeholder = 'Type a guess',
  round = 0,
  adornment,
  onType,
}: GuessInputProps) {
  const [input, setInput] = useState('')
  const [seenRound, setSeenRound] = useState(round)
  const inputRef = useRef<HTMLInputElement>(null)

  // A new round (a guess or a timeout landed): start the field afresh.
  if (round !== seenRound) {
    setSeenRound(round)
    setInput('')
  }

  // Keep the cursor in the field between guesses.
  useEffect(() => {
    if (!busy && !disabled) inputRef.current?.focus({ preventScroll: true })
  }, [busy, disabled])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const guess = input.trim()
    if (!guess || disabled || busy) return
    if (await onSubmit(guess)) setInput('')
  }

  const canSubmit = input.trim().length > 0 && !disabled && !busy

  return (
    <form onSubmit={handleSubmit} className="relative w-full">
      <label htmlFor="guess" className="sr-only">
        Your guess
      </label>
      <input
        ref={inputRef}
        id="guess"
        type="text"
        // Browsers' own autofill and phones' predictive text would suggest names too.
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="send"
        value={input}
        onChange={e => {
          setInput(e.target.value)
          onType?.()
        }}
        disabled={disabled}
        readOnly={busy}
        placeholder={placeholder}
        className={`h-12 w-full rounded-full border-2 border-line bg-paper pl-5 ${adornment ? 'pr-36' : 'pr-28'} text-[17px] text-ink outline-none
                   transition-colors duration-150 placeholder:text-mute focus:border-ink
                   disabled:cursor-not-allowed disabled:opacity-60 sm:h-13`}
      />
      <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-2.5">
        {adornment}
        <button
          type="submit"
          disabled={!canSubmit}
          className="inline-flex h-9 items-center rounded-full bg-ink px-5 text-[15px] font-semibold text-white
                     transition-colors duration-150 disabled:bg-faint disabled:text-ink/70 sm:h-10"
        >
          {busy ? (
            <span className="inline-flex items-center gap-1" aria-label="Checking">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white [animation-delay:120ms]" />
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white [animation-delay:240ms]" />
            </span>
          ) : (
            'Submit'
          )}
        </button>
      </div>
    </form>
  )
}
