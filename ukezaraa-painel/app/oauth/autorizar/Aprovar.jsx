"use client";
import { useEffect, useState } from "react";

export default function Aprovar({ params }) {
  const [admin, setAdmin] = useState(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/admin/me", { cache: "no-store" }).then((r) => r.json()).then((d) => setAdmin(!!d.admin)).catch(() => setAdmin(false));
  }, []);

  async function decide(deny) {
    setBusy(true); setError("");
    try {
      if (!admin && !deny) {
        const l = await fetch("/api/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password, remember: true }) });
        const d = await l.json().catch(() => ({}));
        if (!l.ok) throw new Error(d.error || "Senha incorreta.");
      }
      const r = await fetch("/api/oauth/approve", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...params, deny }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Não foi possível autorizar.");
      window.location.href = d.redirect;
    } catch (e) {
      setError(e.message); setBusy(false);
    }
  }

  if (admin === null) return <p className="hint">Carregando…</p>;
  return (
    <form className="oauth-form" onSubmit={(e) => { e.preventDefault(); decide(false); }}>
      {!admin && (
        <input className="text" type="password" autoFocus autoComplete="current-password" placeholder="Senha do estúdio"
          value={password} onChange={(e) => setPassword(e.target.value)} />
      )}
      {error && <div className="notice err">{error}</div>}
      <button className="btn big" disabled={busy || (!admin && !password)}>{busy ? "Conectando…" : "Autorizar o Claude"}</button>
      {admin !== null && admin && <button type="button" className="btn ghost" disabled={busy} onClick={() => decide(true)}>Recusar</button>}
    </form>
  );
}
