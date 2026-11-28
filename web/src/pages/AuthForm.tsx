import type { ComponentProps } from "react";
import { FormCard } from "../forms";

/** A form card centred on its own page, for signing in and account settings. */
export function AuthForm(props: Omit<ComponentProps<typeof FormCard>, "brand">) {
  return (
    <main className="auth">
      <FormCard brand {...props} />
    </main>
  );
}

export const MIN_PASSWORD = 8;
