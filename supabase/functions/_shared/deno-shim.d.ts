/**
 * Just enough of the Deno global for `tsc -p supabase/functions/_shared` to
 * typecheck the functions under Node (Deno itself is not installed locally).
 * The edge runtime never loads this file.
 */
declare const Deno: {
  env: { get(key: string): string | undefined }
  serve(handler: (request: Request) => Response | Promise<Response>): unknown
}
