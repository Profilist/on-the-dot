import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { foldForSearch, suggest, type Suggestion } from '../../../lib/suggest'

interface GuessInputProps {
  /** Resolves true when the guess was taken (the field then clears). */
  onSubmit: (guess: string) => Promise<boolean>
  disabled?: boolean
  /** A guess is on its way: the field stays focused (so a phone keeps its keyboard) but can't be sent. */
  busy?: boolean
  placeholder?: string
  /** Names the autocomplete may offer. */
  pool?: readonly string[]
  /** Names already guessed, left out of the suggestions. */
  exclude?: readonly string[]
  /** Changes with every guess the server records, so a timeout clears the field too. */
  round?: number
  /** Something small shown inside the field, before the send button (the clock). */
  adornment?: ReactNode
}

const LIMIT = 5

export function GuessInput({
  onSubmit,
  disabled = false,
  busy = false,
  placeholder = 'Type a guess',
  pool = [],
  exclude = [],
  round = 0,
  adornment,
}: GuessInputProps) {
  const [input, setInput] = useState('')
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(-1)
  const [seenRound, setSeenRound] = useState(round)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()

  // A new round (a guess or a timeout landed): start the field afresh.
  if (round !== seenRound) {
    setSeenRound(round)
    setInput('')
    setOpen(false)
    setHighlight(-1)
  }

  // Keep the cursor in the field between guesses.
  useEffect(() => {
    if (!busy && !disabled) inputRef.current?.focus({ preventScroll: true })
  }, [busy, disabled])

  const suggestions = useMemo(
    () => (open ? suggest(input, pool, { limit: LIMIT, exclude }) : []),
    [open, input, pool, exclude],
  )
  // Nothing to offer once the field already says exactly the one suggestion.
  const showList =
    suggestions.length > 0 &&
    !disabled &&
    !(suggestions.length === 1 && foldForSearch(suggestions[0].name).text === foldForSearch(input).text)

  const choose = (name: string) => {
    setInput(name)
    setOpen(false)
    setHighlight(-1)
    inputRef.current?.focus({ preventScroll: true })
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const guess = input.trim()
    if (!guess || disabled || busy) return
    setOpen(false)
    setHighlight(-1)
    if (await onSubmit(guess)) setInput('')
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!open) {
        setOpen(true)
        e.preventDefault()
        return
      }
      if (!showList) return
      e.preventDefault()
      const n = suggestions.length
      setHighlight(h => (e.key === 'ArrowDown' ? (h + 1) % n : h <= 0 ? n - 1 : h - 1))
    } else if (e.key === 'Enter' && showList && highlight >= 0) {
      // Picking fills the field; a second Enter sends it. A slip costs a guess.
      e.preventDefault()
      choose(suggestions[highlight].name)
    } else if (e.key === 'Escape' && showList) {
      e.preventDefault()
      setOpen(false)
      setHighlight(-1)
    }
  }

  const canSubmit = input.trim().length > 0 && !disabled && !busy
  const active = showList && highlight >= 0 ? `${listId}-${highlight}` : undefined

  return (
    <form onSubmit={handleSubmit} className="relative w-full">
      <label htmlFor="guess" className="sr-only">
        Your guess
      </label>
      <input
        ref={inputRef}
        id="guess"
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={active}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="send"
        value={input}
        onChange={e => {
          setInput(e.target.value)
          setOpen(true)
          setHighlight(-1)
        }}
        onKeyDown={handleKeyDown}
        onBlur={() => {
          setOpen(false)
          setHighlight(-1)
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
                     transition-opacity duration-150 disabled:opacity-20 sm:h-10"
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

      <ul
        id={listId}
        role="listbox"
        aria-label="Suggestions"
        hidden={!showList}
        className="absolute inset-x-0 top-[calc(100%+6px)] z-40 overflow-hidden rounded-lg border border-line bg-paper py-1 shadow-[0_8px_28px_rgb(0_0_0/0.14)]"
      >
        {showList &&
          suggestions.map((s, i) => (
            <li
              key={s.name}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === highlight}
              // Keep focus (and a phone's keyboard) in the field.
              onPointerDown={e => e.preventDefault()}
              onClick={() => choose(s.name)}
              onPointerEnter={e => e.pointerType === 'mouse' && setHighlight(i)}
              className={`flex h-11 cursor-pointer items-center truncate px-5 text-[16px] ${i === highlight ? 'bg-soft' : ''}`}
            >
              <Highlighted suggestion={s} />
            </li>
          ))}
      </ul>
    </form>
  )
}

function Highlighted({ suggestion: { name, match } }: { suggestion: Suggestion }) {
  if (!match) return <span className="truncate">{name}</span>
  return (
    <span className="truncate">
      {name.slice(0, match.start)}
      <strong className="font-bold">{name.slice(match.start, match.end)}</strong>
      {name.slice(match.end)}
    </span>
  )
}
