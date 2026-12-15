// Inline error under the chat: what went wrong, plus Retry (resends the last message) when that can help.
type Props = { message: string; onRetry?: () => void };

export function ErrorCard({ message, onRetry }: Props) {
  return (
    <div
      role="alert"
      className="mx-4 mb-2 flex items-center gap-3 rounded-lg border border-danger bg-danger/5 px-3 py-2 text-sm text-danger"
    >
      <p className="flex-1">{message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="min-h-11 rounded-md border border-current px-4 font-medium">
          Retry
        </button>
      )}
    </div>
  );
}