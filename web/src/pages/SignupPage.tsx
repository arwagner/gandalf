import { useState } from "react";
import { Link } from "react-router";
import { api } from "../api";
import { useAuth } from "../auth";
import { TextInput } from "../forms";
import { AuthForm, MIN_PASSWORD } from "./AuthForm";

export function SignupPage() {
  const { setUser } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  return (
    <AuthForm
      title="Create an account"
      submitLabel="Create account"
      onSubmit={async () => setUser(await api.signup(email, password))}
      footer={
        <span>
          Have an account? <Link to="/login">Sign in</Link>
        </span>
      }
    >
      <TextInput label="Email" type="email" value={email} onChange={setEmail} autoComplete="email" />
      <TextInput label="Password" type="password" value={password} onChange={setPassword} autoComplete="new-password" minLength={MIN_PASSWORD} />
      <p className="hint">At least {MIN_PASSWORD} characters.</p>
    </AuthForm>
  );
}
