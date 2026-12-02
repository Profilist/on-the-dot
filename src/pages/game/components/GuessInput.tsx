import { useEffect, useRef, useState, type FormEvent } from 'react'

interface GuessInputProps {
  onSubmit: (guess: string) => Promise<void> | void
  disabled?: boolean
  placeholder?: string
}

export function GuessInput({ onSubmit, disabled = false, placeholder = 'type a guess' }: GuessInputProps) {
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
      await onSubmit(guess)
      setInput('')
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
        onChange={e => setInput(e.target.value)}
        disabled={disabled}
        readOnly={pending}
        placeholder={placeholder}
        className="h-14 w-full rounded-2xl border border-transparent bg-soft pl-5 pr-28 text-lg text-ink outline-none
                   transition-[background-color,border-color] duration-150 ease-dot
                   placeholder:text-mute hover:border-line focus:border-line-on focus:bg-white
                   disabled:cursor-not-allowed disabled:opacity-60 sm:h-16 sm:text-xl"
      />
      <button
        type="submit"
        disabled={!canSubmit}
        className="absolute right-2 top-1/2 inline-flex h-10 -translate-y-1/2 items-center gap-1.5 rounded-full bg-ink px-4 text-sm text-white
                   transition-[background-color,opacity] duration-150 ease-dot hover:bg-black disabled:opacity-25 sm:h-11"
      >
        {pending ? (
          <span className="inline-flex items-center gap-1" aria-label="Checking">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white [animation-delay:120ms]" />
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white [animation-delay:240ms]" />
          </span>
        ) : (
          <>
            guess
            <span aria-hidden className="text-white/50">
              ↵
            </span>
          </>
        )}
      </button>
    </form>
  )
}
