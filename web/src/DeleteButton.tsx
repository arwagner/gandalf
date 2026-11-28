import { useState } from "react";

/** A button that asks for confirmation, then runs `onDelete`, showing any error beside it. */
export function DeleteButton({ label, confirmText, onDelete }: { label: string; confirmText: string; onDelete: () => Promise<void> }) {
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function handleClick() {
    if (!window.confirm(confirmText)) return;
    setError(undefined);
    setBusy(true);
    try {
      await onDelete();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="danger" disabled={busy} onClick={handleClick}>
        {label}
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
