import { useEffect, useRef, useState, type FormEvent } from 'react'

interface GuessInputProps {
  /** Resolves true when the guess was taken (the field then clears). */
  onSubmit: (guess: string) => Promise<boolean>
  disabled?: boolean
  placeholder?: string
  /** The field was edited: clears whatever the last submit had to say about it. */
  onType?: () => void
}

export function GuessInput({ onSubmit, disabled = false, placeholder = 'Type a guess', onType }: GuessInputProps) {
  const [input, setInput] = useState('')
  const [pending, setPending] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  // Keep the cursor in the field between guesses.
  useEffect(() => {
    if (!pending && !disabled) inputRef.current?.focus({ preventScroll: true })
  }, [pending, disabled])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const guess = input.trim()
    if (!guess || disabled || pending) return
    setPending(true)
    try {
      if (await onSubmit(guess)) setInput('')
    } finally {
      setPending(false)
    }
  }

  const canSubmit = input.trim().length > 0 && !disabled && !pending

  return (
    <form onSubmit={handleSubmit} className="relative w-full">
      <label htmlFor="guess" className="sr-only">
        Your guess
      </label>
      <input
        ref={inputRef}
        id="guess"
        type="text"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        value={input}
        onChange={e => {
          setInput(e.target.value)
          onType?.()
        }}
        disabled={disabled}
        readOnly={pending}
        placeholder={placeholder}
        className="h-12 w-full rounded-full border-2 border-line bg-paper pl-5 pr-28 text-[17px] text-ink outline-none
                   transition-colors duration-150 placeholder:text-mute focus:border-ink
                   disabled:cursor-not-allowed disabled:opacity-60 sm:h-13"
      />
      <button
        type="submit"
        disabled={!canSubmit}
        className="absolute right-1.5 top-1/2 inline-flex h-9 -translate-y-1/2 items-center rounded-full bg-ink px-5 text-[15px] font-semibold text-white
                   transition-opacity duration-150 disabled:opacity-20 sm:h-10"
      >
        {pending ? (
          <span className="inline-flex items-center gap-1" aria-label="Checking">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white [animation-delay:120ms]" />
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white [animation-delay:240ms]" />
          </span>
        ) : (
          'Submit'
        )}
      </button>
    </form>
  )
}
