/**
 * The one door to the daily-mode server: today, start, hint, guess and reveal, typed
 * by the shared contract. Every network call the game makes goes through here.
 *
 * Set VITE_DAILY_API=mock to play against an in-memory fake instead (see
 * dailyApi.mock.ts); that is also the default in dev when no Supabase URL is
 * configured.
 */
import type {
  ApiError,
  ApiErrorCode,
  GuessRequest,
  GuessResponse,
  HintRequest,
  HintResponse,
  RevealRequest,
  RevealResponse,
  StartRequest,
  StartResponse,
  TodayRequest,
  TodayResponse,
} from '../../supabase/functions/_shared/contracts.ts'

export interface DailyApi {
  today(req: TodayRequest): Promise<TodayResponse>
  start(req: StartRequest): Promise<StartResponse>
  hint(req: HintRequest): Promise<HintResponse>
  guess(req: GuessRequest): Promise<GuessResponse>
  reveal(req: RevealRequest): Promise<RevealResponse>
}

/** A server ApiError code, or 'network' when the server could not be reached or answered nonsense. */
export type DailyErrorCode = ApiErrorCode | 'network'

export class DailyApiError extends Error {
  readonly code: DailyErrorCode
  readonly status: number | null

  constructor(code: DailyErrorCode, message: string, status: number | null = null) {
    super(message)
    this.name = 'DailyApiError'
    this.code = code
    this.status = status
  }

  /** Worth offering a retry: the network, or a fault on the server's side. */
  get retryable(): boolean {
    return this.code === 'network' || this.code === 'internal'
  }
}

export function asDailyError(err: unknown): DailyApiError {
  if (err instanceof DailyApiError) return err
  return new DailyApiError('network', err instanceof Error ? err.message : String(err))
}

const API_CODES: ReadonlySet<string> = new Set<ApiErrorCode>([
  'bad_request',
  'puzzle_not_live',
  'no_puzzle_today',
  'session_not_found',
  'session_finished',
  'not_finished',
  'internal',
])

function isApiError(body: unknown): body is ApiError {
  if (typeof body !== 'object' || body === null) return false
  const error = (body as { error?: unknown }).error
  return (
    typeof error === 'object' &&
    error !== null &&
    API_CODES.has((error as { code?: unknown }).code as string) &&
    typeof (error as { message?: unknown }).message === 'string'
  )
}

/** Turns a function's HTTP response into its body, or throws a typed DailyApiError. */
export async function readResponse<T>(response: Response): Promise<T> {
  let body: unknown = null
  try {
    body = await response.json()
  } catch {
    // Not JSON (a proxy error page, an empty 502): handled below.
  }
  if (isApiError(body)) {
    throw new DailyApiError(body.error.code, body.error.message, response.status)
  }
  if (!response.ok || body === null || typeof body !== 'object') {
    throw new DailyApiError('network', `The server answered ${response.status}.`, response.status)
  }
  return body as T
}

const TIMEOUT_MS = 15_000

/**
 * The real API: POST /functions/v1/<name> with the anon key, which the
 * functions' JWT check needs.
 */
export function createHttpApi(baseUrl: string, anonKey: string, fetchImpl: typeof fetch = fetch): DailyApi {
  const root = `${baseUrl.replace(/\/+$/, '')}/functions/v1`

  async function call<Req, Res>(name: string, body: Req): Promise<Res> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
    let response: Response
    try {
      response = await fetchImpl(`${root}/${name}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${anonKey}`,
          apikey: anonKey,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      })
    } catch (err) {
      const aborted = err instanceof DOMException && err.name === 'AbortError'
      throw new DailyApiError('network', aborted ? 'The server took too long to answer.' : 'Could not reach the server.')
    } finally {
      clearTimeout(timer)
    }
    return readResponse<Res>(response)
  }

  return {
    today: (req) => call('today', req),
    start: (req) => call('start', req),
    hint: (req) => call('hint', req),
    guess: (req) => call('guess', req),
    reveal: (req) => call('reveal', req),
  }
}

/** A stand-in that fails every call, so a misconfigured build shows an error instead of a blank page. */
function unconfiguredApi(): DailyApi {
  const fail = () => Promise.reject(new DailyApiError('network', 'The game server is not configured.'))
  return { today: fail, start: fail, hint: fail, guess: fail, reveal: fail }
}

let instance: Promise<DailyApi> | null = null

/** The API this build plays against (memoised). */
export function getDailyApi(): Promise<DailyApi> {
  if (!instance) {
    const env = import.meta.env
    const url: string | undefined = env.VITE_SUPABASE_URL
    const key: string | undefined = env.VITE_SUPABASE_ANON_KEY
    const useMock = env.VITE_DAILY_API === 'mock' || (env.DEV && (!url || !key))
    if (useMock) {
      // Loaded on demand so the mock and its fake list stay out of production bundles.
      instance = import('./dailyApi.mock').then((m) => m.createMockApi(m.mockOptionsFromEnv()))
    } else if (url && key) {
      instance = Promise.resolve(createHttpApi(url, key))
    } else {
      instance = Promise.resolve(unconfiguredApi())
    }
  }
  return instance
}
