/**
 * Checks that the browser can read none of the daily-mode tables.
 *
 * 1. Over the REST API with the anon key: every select returns no rows (or is
 *    refused), and an insert is refused. With the service role key, if given,
 *    it also confirms the tables are not simply empty.
 * 2. In SQL as the anon and authenticated roles (needs DATABASE_URL, default
 *    the local stack): selects return nothing or are refused.
 *
 * Exits 1 on any leak.
 */
import { connect } from './db.ts'

export const DAILY_TABLES = [
  'categories',
  'snapshots',
  'items',
  'item_aliases',
  'candidates',
  'daily_puzzles',
  'sessions',
  'guess_tallies',
  'miss_log',
] as const

export async function checkRls(): Promise<boolean> {
  const url = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321'
  const anon = process.env.SUPABASE_ANON_KEY
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!anon) throw new Error('set SUPABASE_ANON_KEY (and SUPABASE_SERVICE_ROLE_KEY to confirm rows exist)')
  let ok = true
  const fail = (msg: string) => {
    ok = false
    console.log(`LEAK  ${msg}`)
  }

  const rest = async (key: string, table: string, init?: RequestInit) =>
    fetch(`${url}/rest/v1/${table}?select=*&limit=1`, {
      ...init,
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...init?.headers },
    })

  for (const table of DAILY_TABLES) {
    const res = await rest(anon, table)
    const body = await res.text()
    let rows = -1
    if (res.ok) rows = (JSON.parse(body) as unknown[]).length
    if (rows > 0) fail(`anon REST select on ${table} returned rows`)

    let serviceRows: number | null = null
    if (service) {
      const s = await rest(service, table)
      serviceRows = s.ok ? ((await s.json()) as unknown[]).length : null
    }

    const insert = await rest(anon, table, { method: 'POST', body: '{}', headers: { Prefer: 'return=minimal' } })
    if (insert.ok) fail(`anon REST insert into ${table} succeeded`)

    console.log(
      `ok    ${table.padEnd(14)} anon select: ${res.ok ? `${rows} rows` : `refused ${res.status}`}, ` +
        `anon insert: refused ${insert.status}` +
        (serviceRows === null ? '' : `, service role sees ${serviceRows > 0 ? 'rows' : 'nothing (empty table?)'}`),
    )
  }

  const db = await connect()
  try {
    for (const role of ['anon', 'authenticated']) {
      for (const table of DAILY_TABLES) {
        await db.query('begin')
        try {
          await db.query(`set local role ${role}`)
          const { rows } = await db.query(`select count(*)::int as n from public.${table}`)
          if (rows[0].n > 0) fail(`SQL as ${role}: ${table} shows ${rows[0].n} rows`)
          else console.log(`ok    SQL as ${role}: ${table} shows 0 rows`)
        } catch (e) {
          console.log(`ok    SQL as ${role}: ${table} refused (${(e as Error).message})`)
        } finally {
          await db.query('rollback')
        }
      }
    }
  } finally {
    await db.end()
  }
  return ok
}
