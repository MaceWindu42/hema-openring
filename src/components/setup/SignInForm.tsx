"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { APP_NAME } from "@/lib/app";
import { ApiError, api } from "@/lib/client/api";

export function SignInForm({ notice = null }: { notice?: string | null }) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/sign-in", { body: { name, password } });
      router.replace("/desk");
      router.refresh();
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : "That did not work. Try again.");
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto w-full max-w-md p-4 sm:p-8">
      <p className="text-lg font-semibold text-soft">{APP_NAME}</p>
      <h1 className="mt-1 text-4xl font-bold">Organiser sign-in</h1>
      {notice && (
        <p className="notice notice-good mt-6" role="status">
          {notice}
        </p>
      )}
      <form className="card mt-6 flex flex-col gap-5" onSubmit={submit}>
        <div>
          <label className="label" htmlFor="name">
            Sign-in name
          </label>
          <input
            id="name"
            className="field"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            maxLength={60}
            required
            autoFocus
          />
        </div>
        <div>
          <label className="label" htmlFor="password">
            Password
          </label>
          <input
            id="password"
            className="field"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            maxLength={200}
            required
          />
        </div>
        {error && (
          <p className="notice notice-warn" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary min-h-14 text-lg" disabled={busy}>
          {busy ? "Signing in" : "Sign in"}
        </button>
      </form>
      <p className="mt-6 text-base text-soft">
        Setting up a ring screen instead? <Link className="underline" href="/start">Go to ring screen start-up</Link>.
      </p>
    </main>
  );
}
