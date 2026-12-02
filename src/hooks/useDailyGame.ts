/**
 * The daily loop: today → Start → four guesses against the server's clock →
 * reveal. The server is the truth for everything; this hook only asks it,
 * keeps the latest SessionState, and sends a timeout when the clock runs out.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { PuzzleInfo, RevealResponse, SessionState } from '../../supabase/functions/_shared/contracts.ts'
import { asDailyError, getDailyApi, type DailyApi, type DailyApiError } from '../lib/dailyApi'
import { clockOffsetMs, msUntil } from '../lib/clock'
import { getAnonId, rememberVariant } from '../lib/player'

export type DailyView =
  | { kind: 'loading' }
  /** Nothing to play: no puzzle today, a stale tab, or the server unreachable on load. */
  | { kind: 'error'; error: DailyApiError }
  /** Today's puzzle, not started: the Start screen. */
  | { kind: 'start'; puzzle: PuzzleInfo }
  | { kind: 'game'; session: SessionState }

/** A guess to call out (verdict toast, shake). `id` changes every time. */
export interface GuessEvent {
  id: number
  index: number
}

export interface DailyGame {
  view: DailyView
  anonId: string
  /** Server clock minus ours, ms. */
  offsetMs: number
  /** Start pressed, waiting for the server. */
  starting: boolean
  /** A guess (or timeout) is in flight. */
  busy: boolean
  /** The last start/guess failed but the game can go on (retry). */
  actionError: DailyApiError | null
  lastEvent: GuessEvent | null
  /** The fourth guess landed during this visit (rather than a finished game being resumed). */
  finishedHere: boolean
  reveal: RevealResponse | null
  revealError: DailyApiError | null
  reload: () => void
  /** Resolves true once the category is revealed. */
  start: () => Promise<boolean>
  /** Resolves true when the server took the guess. */
  guess: (text: string) => Promise<boolean>
  /** Asks the server for the hint (recorded as used). Resolves true once the clue is in. */
  showHint: () => Promise<boolean>
  /** The hint request is in flight. */
  hinting: boolean
  /** Re-read the session from the server (after a failed guess). */
  resync: () => Promise<void>
  retryReveal: () => void
}

export function useDailyGame(): DailyGame {
  const [anonId] = useState(getAnonId)
  const apiRef = useRef<Promise<DailyApi>>(null)
  apiRef.current ??= getDailyApi()

  const [view, setView] = useState<DailyView>({ kind: 'loading' })
  const [offsetMs, setOffsetMs] = useState(0)
  const [starting, setStarting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [hinting, setHinting] = useState(false)
  const [actionError, setActionError] = useState<DailyApiError | null>(null)
  const [lastEvent, setLastEvent] = useState<GuessEvent | null>(null)
  const [finishedHere, setFinishedHere] = useState(false)
  const [reveal, setReveal] = useState<RevealResponse | null>(null)
  const [revealError, setRevealError] = useState<DailyApiError | null>(null)
  const [revealTry, setRevealTry] = useState(0)

  const sessionRef = useRef<SessionState | null>(null)
  const busyRef = useRef(false)
  const eventId = useRef(0)

  /** Runs a call and corrects our idea of the server's clock from its answer. */
  const timed = useCallback(async <T,>(run: (api: DailyApi) => Promise<T>, serverNow: (res: T) => string) => {
    const api = await apiRef.current!
    const sentAt = Date.now()
    const res = await run(api)
    setOffsetMs(clockOffsetMs(serverNow(res), sentAt, Date.now()))
    return res
  }, [])

  /** Takes a fresh SessionState from the server, calling out any guesses it added. */
  const applySession = useCallback((next: SessionState, opts: { announce: boolean }) => {
    const prev = sessionRef.current
    sessionRef.current = next
    rememberVariant(next.variant)
    if (opts.announce && prev && next.guesses.length > prev.guesses.length) {
      setLastEvent({ id: ++eventId.current, index: next.guesses.length - 1 })
      if (prev.status === 'playing' && next.status === 'finished') setFinishedHere(true)
    }
    setView({ kind: 'game', session: next })
  }, [])

  const load = useCallback(async () => {
    setView({ kind: 'loading' })
    setActionError(null)
    try {
      const res = await timed((api) => api.today({ anonId }), (r) => r.serverNow)
      if (res.session) applySession(res.session, { announce: false })
      else {
        sessionRef.current = null
        setView({ kind: 'start', puzzle: res.puzzle })
      }
    } catch (err) {
      setView({ kind: 'error', error: asDailyError(err) })
    }
  }, [anonId, timed, applySession])

  // The first load; everything after it is driven by the player. (load is stable.)
  useEffect(() => {
    load()
  }, [load])

  const start = useCallback(async (): Promise<boolean> => {
    if (view.kind !== 'start' || starting) return false
    setStarting(true)
    setActionError(null)
    try {
      const res = await timed(
        (api) => api.start({ anonId, puzzleNo: view.puzzle.puzzleNo }),
        (r) => r.session.serverNow,
      )
      applySession(res.session, { announce: false })
      return true
    } catch (err) {
      const e = asDailyError(err)
      if (e.code === 'puzzle_not_live' || e.code === 'no_puzzle_today') setView({ kind: 'error', error: e })
      else setActionError(e)
      return false
    } finally {
      setStarting(false)
    }
  }, [view, starting, anonId, timed, applySession])

  const resync = useCallback(async () => {
    setActionError(null)
    try {
      const res = await timed((api) => api.today({ anonId }), (r) => r.serverNow)
      if (res.session) applySession(res.session, { announce: true })
      else setView({ kind: 'start', puzzle: res.puzzle })
    } catch (err) {
      setActionError(asDailyError(err))
    }
  }, [anonId, timed, applySession])

  const send = useCallback(
    async (text: string): Promise<boolean> => {
      const session = sessionRef.current
      if (!session || session.status !== 'playing' || busyRef.current) return false
      busyRef.current = true
      setBusy(true)
      setActionError(null)
      try {
        const res = await timed(
          (api) => api.guess({ anonId, sessionId: session.sessionId, text }),
          (r) => r.session.serverNow,
        )
        applySession(res.session, { announce: true })
        return true
      } catch (err) {
        const e = asDailyError(err)
        if (e.code === 'session_finished' || e.code === 'session_not_found') {
          // The server moved on without us (another tab, a late timeout): catch up.
          busyRef.current = false
          await resync()
        } else {
          setActionError(e)
        }
        return false
      } finally {
        busyRef.current = false
        setBusy(false)
      }
    },
    [anonId, timed, applySession, resync],
  )

  const guess = useCallback((text: string) => send(text), [send])

  const showHint = useCallback(async (): Promise<boolean> => {
    const session = sessionRef.current
    if (!session) return false
    if (session.anchorClue !== null) return true
    setHinting(true)
    setActionError(null)
    try {
      const res = await timed(
        (api) => api.hint({ anonId, sessionId: session.sessionId }),
        (r) => r.session.serverNow,
      )
      // Announce: a timeout that fell due on the way in shows like any other.
      applySession(res.session, { announce: true })
      return res.session.anchorClue !== null
    } catch (err) {
      setActionError(asDailyError(err))
      return false
    } finally {
      setHinting(false)
    }
  }, [anonId, timed, applySession])

  // The per-guess clock. When it runs out, send '' (a timeout); the server
  // would record it anyway, but this way the ✕ lands on time.
  const session = view.kind === 'game' ? view.session : null
  const deadline = session?.status === 'playing' ? session.guessDeadline : null
  const firedFor = useRef<string | null>(null)
  useEffect(() => {
    if (deadline === null) return
    let timer = 0
    const arm = () => {
      const left = msUntil(deadline, offsetMs) ?? 0
      timer = window.setTimeout(() => {
        if (firedFor.current === deadline) return
        // A guess is on its way: its answer brings the next deadline, or, if
        // it fails, `busy` changes and this re-arms with no time left.
        if (busyRef.current) return
        firedFor.current = deadline
        send('')
      }, left)
    }
    arm()
    // Background tabs throttle timers; check again on return.
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      clearTimeout(timer)
      arm()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [deadline, offsetMs, busy, send])

  // The full list, once the game is over.
  const sessionId = session?.sessionId ?? null
  const finished = session?.status === 'finished'
  useEffect(() => {
    if (!finished || sessionId === null) return
    let live = true
    setRevealError(null)
    apiRef.current!
      .then((api) => api.reveal({ anonId, sessionId }))
      .then(
        (res) => live && setReveal(res),
        (err) => live && setRevealError(asDailyError(err)),
      )
    return () => {
      live = false
    }
  }, [finished, sessionId, anonId, revealTry])

  return {
    view,
    anonId,
    offsetMs,
    starting,
    busy,
    actionError,
    lastEvent,
    finishedHere,
    reveal,
    revealError,
    reload: load,
    start,
    guess,
    showHint,
    hinting,
    resync,
    retryReveal: () => setRevealTry((n) => n + 1),
  }
}
