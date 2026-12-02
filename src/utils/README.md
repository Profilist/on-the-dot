# Title matcher

`titleMatcher.ts` re-exports the strict guess matcher from
`supabase/functions/_shared/matcher.ts`, which the edge functions and the
content importer share. The rules (exact title or alias first, typos only in
narrow cases, off-list names never corrected) are documented at the top of
that file and in `docs/daily-mode.md`.

Tests: `npm test` (vitest, `supabase/functions/_shared/matcher.test.ts`).
