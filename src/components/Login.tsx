import { useState } from "react";
import type { FormEvent } from "react";
import { api } from "../api.ts";

export function Login(props: { onDone: () => void }) {
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.login(passcode);
      props.onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in");
      setBusy(false);
    }
  }

  return (
    <form className="login card form" onSubmit={submit}>
      <h1>Macro Tracker</h1>
      <label>
        Passcode
        <input type="password" value={passcode} onChange={(e) => setPasscode(e.target.value)} autoFocus autoComplete="current-password" />
      </label>
      {error && <p className="error">{error}</p>}
      <button className="primary" disabled={busy || !passcode}>
        Sign in
      </button>
    </form>
  );
}
