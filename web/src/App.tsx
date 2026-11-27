import { Navigate, Route, Routes } from "react-router";
import { useAuth } from "./auth";
import { ChangePasswordPage } from "./pages/ChangePasswordPage";
import { HomePage } from "./pages/HomePage";
import { LoginPage } from "./pages/LoginPage";
import { SignupPage } from "./pages/SignupPage";

export function App() {
  const { user } = useAuth();

  if (user === undefined) return <p className="loading">Loading…</p>;

  return (
    <Routes>
      {user ? (
        <>
          <Route path="/" element={<HomePage user={user} />} />
          <Route path="/account/password" element={<ChangePasswordPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </>
      ) : (
        <>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </>
      )}
    </Routes>
  );
}
