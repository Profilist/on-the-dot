# Daily-mode edge functions (track C)

`today`, `start`, `guess` and `reveal` implement the request/response types in
`contracts.ts` (POST, JSON, `ApiError` on failure). See `docs/daily-mode.md`.

| File | What |
|---|---|
| `contracts.ts`, `matcher.ts` | Shared with the client and importer (not owned here). |
| `game.ts` | Pure rules: server clock and timeouts, judging a guess, score, suggestion pool, crowd %. |
| `anchor.ts` | Anchor clue: day override → snapshot clue → rendered from #100 ("#100 has 4.2M followers"). |
| `variant.ts` | Timer A/B assignment (FNV-1a of the anon id). |
| `streak.ts` | `computeStreak` (not in the contract yet; `loadUserStreak` in db.ts feeds it). |
| `db.ts` | Service-role supabase-js client and every query. |
| `session.ts` | Row → `SessionState`, recording due timeouts, the conditional commit. |
| `http.ts`, `config.ts` | CORS/JSON/errors, environment. |

Database helpers (`daily_puzzle`, `daily_commit_guesses`, `daily_crowd_stats`) are
in `supabase/migrations/20261201000300_daily_edge_function_rpcs.sql`.

## Environment

| Variable | Default | |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | provided by the runtime | Service role: the only way into the daily tables. |
| `TIMER_EXPERIMENT` | `split` | `split` \| `timed` \| `untimed`. |
| `CORS_ALLOW_ORIGIN` | `*` | Pin the client origin in production if wanted. |
| `GUESS_SECONDS_OVERRIDE` | unset (30 s) | **Local tests only**: shortens the per-guess clock. |

## Local

```sh
npx supabase functions serve                         # against the running local stack
npx supabase functions serve --env-file short.env    # e.g. GUESS_SECONDS_OVERRIDE=2, TIMER_EXPERIMENT=timed
npm test                                             # pure helpers (vitest)
npx tsc -p supabase/functions/_shared                # typecheck with a Deno shim (no Deno needed)
```
