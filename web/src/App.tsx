import { useEffect, useState } from "react";

type Status = "checking" | "ok" | "down";

export function App() {
  const [status, setStatus] = useState<Status>("checking");

  useEffect(() => {
    fetch("/api/health")
      .then((res) => setStatus(res.ok ? "ok" : "down"))
      .catch(() => setStatus("down"));
  }, []);

  return (
    <main>
      <h1>Gandalf</h1>
      <p>Server: {status}</p>
    </main>
  );
}
