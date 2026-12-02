/**
 * Content tools for daily mode. See scripts/import/README.md.
 *
 *   tsx scripts/import/cli.ts <command> [options]
 */
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { checkRls } from './check-rls.ts'
import { connect } from './db.ts'
import { importSnapshot } from './importer.ts'
import { convertLegacy } from './legacy.ts'
import { prepareSnapshot, SnapshotError } from './prepare.ts'
import { renormalize } from './renormalize.ts'
import { schedulePuzzle } from './schedule.ts'
import { writeSeedSql } from './seed.ts'

const USAGE = `usage: tsx scripts/import/cli.ts <command> [options]

  import <file.json>... [--replace] [--legacy-allow-few-candidates] [--check]
      Validate snapshot files and import each in its own transaction.
      --check: validate only, touch no database.
      --replace: overwrite an unscheduled snapshot with the same category and asOf.
      --legacy-allow-few-candidates: accept fewer than 50 off-list candidates
        (legacy lists only; schedule still refuses them without an override).

  schedule --date YYYY-MM-DD --snapshot <id|slug> [--backup <id|slug>] [--clue TEXT]
           [--allow-draft] [--allow-few-candidates]
      Add the next daily puzzle. A slug means that category's newest snapshot.

  renormalize [--dry-run]
      Recompute every normalized column with the current normalizeTitle.

  convert-legacy [--out DIR] [--table NAME]... [--as-of ISO]
      Read the legacy per-category tables (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
      and write content/snapshots/<slug>/<date>.json files.

  build-seed
      Regenerate supabase/seed.sql from scripts/import/fixtures/seed/.

  check-rls
      Confirm the anon key can read none of the daily-mode tables
      (SUPABASE_URL, SUPABASE_ANON_KEY, optional SUPABASE_SERVICE_ROLE_KEY).

Database commands use DATABASE_URL, defaulting to the local stack
(postgresql://postgres:postgres@127.0.0.1:54322/postgres).`

async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv
  switch (command) {
    case 'import': {
      const { values, positionals } = parseArgs({
        args: rest,
        allowPositionals: true,
        options: {
          replace: { type: 'boolean' },
          'legacy-allow-few-candidates': { type: 'boolean' },
          check: { type: 'boolean' },
        },
      })
      if (positionals.length === 0) throw new UsageError('import needs at least one file')
      let failed = 0
      const db = values.check ? null : await connect()
      try {
        for (const file of positionals) {
          try {
            const prepared = prepareSnapshot(JSON.parse(readFileSync(file, 'utf8')), {
              legacyAllowFewCandidates: values['legacy-allow-few-candidates'],
            })
            for (const w of prepared.warnings) console.warn(`${file}: warning: ${w}`)
            if (!db) {
              console.log(`${file}: ok (${prepared.items.length} items, ${prepared.candidates.length} candidates)`)
              continue
            }
            const r = await importSnapshot(db, prepared, { replace: values.replace })
            console.log(
              `${file}: imported snapshot ${r.snapshotId} (${prepared.category.slug}, ${prepared.status}): ` +
                `${r.items} items, ${r.aliases} spellings, ${r.candidates} candidates` +
                (r.replacedSnapshotId ? `; replaced snapshot ${r.replacedSnapshotId}` : ''),
            )
          } catch (e) {
            failed++
            console.error(`${file}: ${e instanceof SnapshotError ? e.message : `error: ${(e as Error).message}`}`)
          }
        }
      } finally {
        await db?.end()
      }
      return failed > 0 ? 1 : 0
    }

    case 'schedule': {
      const { values } = parseArgs({
        args: rest,
        options: {
          date: { type: 'string' },
          snapshot: { type: 'string' },
          backup: { type: 'string' },
          clue: { type: 'string' },
          'allow-draft': { type: 'boolean' },
          'allow-few-candidates': { type: 'boolean' },
        },
      })
      if (!values.date || !values.snapshot) throw new UsageError('schedule needs --date and --snapshot')
      const db = await connect()
      try {
        const r = await schedulePuzzle(db, {
          date: values.date,
          snapshot: values.snapshot,
          backup: values.backup,
          clue: values.clue,
          allowDraft: values['allow-draft'],
          allowFewCandidates: values['allow-few-candidates'],
        })
        console.log(
          `scheduled puzzle #${r.puzzleNo} on ${r.puzzleDate} (ends ${r.endsAt}): snapshot ${r.snapshotId}` +
            (r.backupSnapshotId ? `, backup ${r.backupSnapshotId}` : '') +
            `, clue ${r.anchorClue === null ? '(generated from #100)' : JSON.stringify(r.anchorClue)}`,
        )
      } finally {
        await db.end()
      }
      return 0
    }

    case 'renormalize': {
      const { values } = parseArgs({ args: rest, options: { 'dry-run': { type: 'boolean' } } })
      const db = await connect()
      try {
        const r = await renormalize(db, { dryRun: values['dry-run'] })
        if (r.problems.length > 0) {
          console.error(`renormalize: rolled back, ${r.problems.length} clash(es):\n  - ${r.problems.join('\n  - ')}`)
          return 1
        }
        console.log(
          `${r.dryRun ? 'dry run, nothing written: ' : ''}` +
            `spellings changed ${r.aliasesChanged} (dropped ${r.aliasesDropped} duplicates), ` +
            `candidates changed ${r.candidatesChanged} (dropped ${r.candidatesDropped}), ` +
            `miss log changed ${r.missLogChanged}, snapshots rewritten ${r.snapshotsTouched}`,
        )
      } finally {
        await db.end()
      }
      return 0
    }

    case 'convert-legacy': {
      const { values } = parseArgs({
        args: rest,
        options: {
          out: { type: 'string', default: 'content/snapshots' },
          table: { type: 'string', multiple: true },
          'as-of': { type: 'string' },
        },
      })
      const reports = await convertLegacy({ outDir: values.out!, tables: values.table, asOf: values['as-of'] })
      for (const r of reports) {
        console.log(
          `${r.importable ? 'ok  ' : 'FIX '} ${r.table} -> ${r.file ?? '(not written)'}: ${r.items} items, ${r.candidates} candidates`,
        )
        for (const n of r.notes) console.log(`       ${n}`)
      }
      return reports.every((r) => r.file !== null) ? 0 : 1
    }

    case 'build-seed': {
      console.log(`wrote ${writeSeedSql()}`)
      return 0
    }

    case 'check-rls': {
      const ok = await checkRls()
      console.log(ok ? 'no leaks' : 'LEAKS FOUND')
      return ok ? 0 : 1
    }

    case undefined:
    case 'help':
    case '--help':
    case '-h':
      console.log(USAGE)
      return 0

    default:
      throw new UsageError(`unknown command "${command}"`)
  }
}

class UsageError extends Error {}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (e) => {
    console.error(e instanceof UsageError ? `${e.message}\n\n${USAGE}` : (e as Error).message)
    process.exit(e instanceof UsageError ? 2 : 1)
  },
)
