/** One quiet line under whatever went wrong, with a way to try again. */
export function InlineError({ message, onRetry, retryLabel = 'Try again' }: { message: string; onRetry?: () => void; retryLabel?: string }) {
  return (
    <p role="alert" className="mt-2 text-center text-sm text-mute">
      {message}
      {onRetry && (
        <>
          {' '}
          <button type="button" onClick={onRetry} className="link font-semibold text-ink">
            {retryLabel}
          </button>
        </>
      )}
    </p>
  )
}
