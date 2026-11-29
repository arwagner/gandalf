import { Navigate, Route, Routes } from "react-router";
import { useAuth } from "./auth";
import { ChangePasswordPage } from "./pages/ChangePasswordPage";
import { Layout } from "./Layout";
import { EditElementPage, NewElementPage } from "./pages/ElementFormPage";
import { LoginPage } from "./pages/LoginPage";
import { SignupPage } from "./pages/SignupPage";
import { EditTemplatePage, NewTemplatePage } from "./pages/TemplateFormPage";
import { EditWorldPage, NewWorldPage } from "./pages/WorldFormPage";
import { WorldPage } from "./pages/WorldPage";
import { WorldsPage } from "./pages/WorldsPage";

export function App() {
  const { user } = useAuth();

  if (user === undefined) return <p className="loading">Loading…</p>;

  return (
    <Routes>
      {user ? (
        <>
          <Route element={<Layout user={user} />}>
            <Route path="/" element={<WorldsPage />} />
            <Route path="/worlds/new" element={<NewWorldPage />} />
            <Route path="/worlds/:worldId" element={<WorldPage />} />
            <Route path="/worlds/:worldId/edit" element={<EditWorldPage />} />
            <Route path="/worlds/:worldId/elements/new" element={<NewElementPage />} />
            <Route path="/worlds/:worldId/elements/:elementId/edit" element={<EditElementPage />} />
            <Route path="/worlds/:worldId/templates/new" element={<NewTemplatePage />} />
            <Route path="/worlds/:worldId/templates/:templateId/edit" element={<EditTemplatePage />} />
          </Route>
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
