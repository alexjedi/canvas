import { useState, type FormEvent } from "react";
import { ApiError, send } from "../../workspace/api";
import { Button } from "../controls/Button";
import { TextField } from "../controls/TextField";

export function Login({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    send("POST", "/login", { password }).then(onDone, (reason) =>
      setError(reason instanceof ApiError && reason.status === 429 ? "Too many attempts. Try again in 15 minutes." : "Wrong password"),
    );
  }

  return (
    <form onSubmit={submit} className="m-auto flex w-72 flex-col gap-2 rounded-2xl bg-panel p-4">
      <h1 className="px-1 pb-1 text-tx">Canvas</h1>
      <TextField label="Password" type="password" autoFocus autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
      {error && <p className="px-1 text-re">{error}</p>}
      <Button variant="solid" type="submit" disabled={!password}>
        Sign in
      </Button>
    </form>
  );
}
