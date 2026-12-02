/**
 * Request plumbing shared by the four functions: CORS, JSON bodies, ApiError.
 */
import type { ApiError, ApiErrorCode } from './contracts.ts'

const STATUS: Record<ApiErrorCode, number> = {
  bad_request: 400,
  puzzle_not_live: 409,
  no_puzzle_today: 503,
  session_not_found: 404,
  session_finished: 409,
  not_finished: 409,
  internal: 500,
}

/** Thrown by handlers; turned into an ApiError response. */
export class ApiFailure extends Error {
  readonly status: number
  constructor(readonly code: ApiErrorCode, message: string, status?: number) {
    super(message)
    this.status = status ?? STATUS[code]
  }
}

/**
 * CORS for the Vite client. CORS_ALLOW_ORIGIN can pin an origin in production;
 * the default '*' is fine because nothing is authorised by cookies.
 */
function corsHeaders(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': Deno.env.get('CORS_ALLOW_ORIGIN') || '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(), 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}

function errorResponse(code: ApiErrorCode, message: string, status = STATUS[code]): Response {
  const body: ApiError = { error: { code, message } }
  return json(body, status)
}

/**
 * Wraps a handler: OPTIONS preflight, POST only, JSON body parsed and checked
 * by `parse`, ApiFailure → ApiError, anything else → 'internal'.
 */
export function endpoint<Req, Res>(
  name: string,
  parse: (body: Record<string, unknown>) => Req,
  handler: (req: Req) => Promise<Res>,
): (request: Request) => Promise<Response> {
  return async (request) => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders() })
    if (request.method !== 'POST') return errorResponse('bad_request', 'Use POST with a JSON body.', 405)
    try {
      let body: unknown
      try {
        body = await request.json()
      } catch {
        throw new ApiFailure('bad_request', 'The body must be JSON.')
      }
      if (typeof body !== 'object' || body === null || Array.isArray(body)) {
        throw new ApiFailure('bad_request', 'The body must be a JSON object.')
      }
      return json(await handler(parse(body as Record<string, unknown>)))
    } catch (err) {
      if (err instanceof ApiFailure) return errorResponse(err.code, err.message, err.status)
      console.error(`[${name}]`, err)
      return errorResponse('internal', 'Something went wrong on our side.')
    }
  }
}

// ---------------------------------------------------------------------------
// Field checks
// ---------------------------------------------------------------------------

export function stringField(
  body: Record<string, unknown>,
  field: string,
  opts: { allowEmpty?: boolean; max: number },
): string {
  const value = body[field]
  if (typeof value !== 'string') throw new ApiFailure('bad_request', `"${field}" must be a string.`)
  if (!opts.allowEmpty && value.trim() === '') throw new ApiFailure('bad_request', `"${field}" is empty.`)
  if (value.length > opts.max) throw new ApiFailure('bad_request', `"${field}" is longer than ${opts.max} characters.`)
  return value
}

export function anonIdField(body: Record<string, unknown>): string {
  return stringField(body, 'anonId', { max: 128 }).trim()
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function sessionIdField(body: Record<string, unknown>): string {
  const value = stringField(body, 'sessionId', { max: 64 }).trim()
  if (!UUID.test(value)) throw new ApiFailure('session_not_found', 'No such session.')
  return value.toLowerCase()
}

export function positiveIntField(body: Record<string, unknown>, field: string): number {
  const value = body[field]
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new ApiFailure('bad_request', `"${field}" must be a positive integer.`)
  }
  return value
}
