import pg from 'pg'

/** The local stack from `npx supabase start`. Never production by default. */
export const LOCAL_DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'

export type Db = pg.PoolClient | pg.Client

/** Where we are about to write, without the password. */
export function describeDatabaseUrl(url: string): string {
  try {
    const u = new URL(url)
    return `${u.hostname}:${u.port || 5432}${u.pathname}`
  } catch {
    return '(unparseable DATABASE_URL)'
  }
}

/**
 * Connects to DATABASE_URL (a direct Postgres connection string; for a hosted
 * project use the session pooler or direct URL from the dashboard, not the
 * REST URL). Falls back to the local Supabase stack.
 */
export async function connect(): Promise<pg.Client> {
  const url = process.env.DATABASE_URL ?? LOCAL_DATABASE_URL
  console.error(`database: ${describeDatabaseUrl(url)}`)
  const client = new pg.Client({ connectionString: url })
  await client.connect()
  return client
}

/** Runs `fn` in a transaction; rolls back on any error. */
export async function inTransaction<T>(db: Db, fn: () => Promise<T>): Promise<T> {
  await db.query('begin')
  try {
    const result = await fn()
    await db.query('commit')
    return result
  } catch (error) {
    await db.query('rollback')
    throw error
  }
}

/** Accepts a snapshot id, or a category slug meaning its newest snapshot. */
export async function resolveSnapshotId(db: Db, ref: string): Promise<number> {
  if (/^\d+$/.test(ref)) {
    const { rows } = await db.query('select id from snapshots where id = $1', [ref])
    if (rows.length === 0) throw new Error(`no snapshot with id ${ref}`)
    return Number(rows[0].id)
  }
  const { rows } = await db.query(
    `select s.id from snapshots s join categories c on c.id = s.category_id
     where c.slug = $1 order by s.as_of desc, s.id desc limit 1`,
    [ref],
  )
  if (rows.length === 0) throw new Error(`no snapshot for category "${ref}"`)
  return Number(rows[0].id)
}
