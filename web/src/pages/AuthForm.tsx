import { useState, type FormEvent, type ReactNode } from "react";

/** A card with a title, the form's fields, an error line and a submit button that disables while busy. */
export function AuthForm({
  title,
  submitLabel,
  onSubmit,
  children,
  footer,
}: {
  title: string;
  submitLabel: string;
  onSubmit: () => Promise<void>;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(undefined);
    setBusy(true);
    try {
      await onSubmit();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <form className="card" onSubmit={handleSubmit}>
        <p className="brand">Gandalf</p>
        <h1>{title}</h1>
        {children}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy}>
          {submitLabel}
        </button>
        {footer && <div className="footer">{footer}</div>}
      </form>
    </main>
  );
}

export function Field({
  label,
  type,
  value,
  onChange,
  autoComplete,
  minLength,
}: {
  label: string;
  type: "email" | "password";
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  minLength?: number;
}) {
  return (
    <label>
      {label}
      <input type={type} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required {...(minLength ? { minLength } : {})} />
    </label>
  );
}

export const MIN_PASSWORD = 8;
