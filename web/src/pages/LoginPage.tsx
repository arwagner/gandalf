import { useState } from "react";
import { Link } from "react-router";
import { api } from "../api";
import { useAuth } from "../auth";
import { TextInput } from "../forms";
import { AuthForm } from "./AuthForm";

export function LoginPage() {
  const { setUser } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  return (
    <AuthForm
      title="Sign in"
      submitLabel="Sign in"
      onSubmit={async () => setUser(await api.login(email, password))}
      footer={
        <>
          <span>
            New here? <Link to="/signup">Create an account</Link>
          </span>
        </>
      }
    >
      <TextInput label="Email" type="email" value={email} onChange={setEmail} autoComplete="email" />
      <TextInput label="Password" type="password" value={password} onChange={setPassword} autoComplete="current-password" />
    </AuthForm>
  );
}
