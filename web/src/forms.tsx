import { useState, type FormEvent, type ReactNode } from "react";

/** A card with a title, the form's fields, an error line and a submit button that disables while busy. */
export function FormCard({
  title,
  brand = false,
  wide = false,
  submitLabel,
  onSubmit,
  children,
  footer,
}: {
  title: string;
  /** Show the app's name above the title, for pages outside the signed-in layout. */
  brand?: boolean;
  /** For forms with more in them than a few inputs. */
  wide?: boolean;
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
    <form className={wide ? "card wide" : "card"} onSubmit={handleSubmit}>
      {brand && <p className="brand">Gandalf</p>}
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
  );
}

export function TextInput({
  label,
  type = "text",
  value,
  onChange,
  autoComplete,
  minLength,
  maxLength,
}: {
  label: string;
  type?: "text" | "email" | "password";
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
  minLength?: number;
  maxLength?: number;
}) {
  return (
    <label>
      {label}
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete ?? "off"}
        required
        {...(minLength ? { minLength } : {})}
        {...(maxLength ? { maxLength } : {})}
      />
    </label>
  );
}
