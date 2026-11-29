import { useState } from "react";
import { Link } from "react-router";
import { api } from "../api";
import { useAuth } from "../auth";
import { TextInput } from "../forms";
import { AuthForm, MIN_PASSWORD } from "./AuthForm";

export function ChangePasswordPage() {
  const { setUser } = useAuth();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <main className="auth">
        <div className="card">
          <p className="brand">Gandalf</p>
          <h1>Password changed</h1>
          <p>You've been signed out everywhere else.</p>
          <div className="footer">
            <Link to="/">Back home</Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <AuthForm
      title="Change your password"
      submitLabel="Change password"
      onSubmit={async () => {
        setUser(await api.changePassword(currentPassword, newPassword));
        setDone(true);
      }}
      footer={<Link to="/">Cancel</Link>}
    >
      <TextInput label="Current password" type="password" value={currentPassword} onChange={setCurrentPassword} autoComplete="current-password" />
      <TextInput label="New password" type="password" value={newPassword} onChange={setNewPassword} autoComplete="new-password" minLength={MIN_PASSWORD} />
      <p className="hint">At least {MIN_PASSWORD} characters. This signs you out everywhere else.</p>
    </AuthForm>
  );
}
