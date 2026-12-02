/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
  /** Production defaults to classic. 'live' enables daily play, 'mock' enables the daily demo. */
  readonly VITE_DAILY_API?: string
  /** Mock only: 'timed' (default) or 'untimed'. */
  readonly VITE_MOCK_VARIANT?: string
  /** Mock only: seconds per guess (default GUESS_SECONDS). */
  readonly VITE_MOCK_GUESS_SECONDS?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
