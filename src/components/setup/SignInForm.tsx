"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { APP_NAME } from "@/lib/app";
import { ApiError, api } from "@/lib/client/api";
import { HELPER_ROLE } from "@/lib/staff-roles";
import { BrandLine } from "../OpenRingMark";
import { Icon } from "../ui/icons";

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
      const answer = await api<{ role?: string }>("/api/auth/sign-in", { body: { name, password } });
      // A check-in helper starts on Check-in, an organiser on Today.
      router.replace(answer.role === HELPER_ROLE ? "/desk/check-in" : "/desk");
      router.refresh();
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : "That did not work. Try again.");
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-6 sm:p-8">
      <BrandLine name={APP_NAME} big />
      <h1 className="mt-6 text-3xl font-bold tracking-tight sm:text-4xl">Organiser sign-in</h1>
      <p className="mt-2 text-lg text-soft">For the organiser desk: fighters, matches, rings and backups.</p>
      {notice && (
        <p className="notice notice-info mt-6 flex items-start gap-3" role="status">
          <Icon name="info" className="mt-0.5 h-5 w-5 shrink-0 text-info" />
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
          <p className="notice notice-danger flex items-center gap-3" role="alert">
            <Icon name="error" className="h-5 w-5 shrink-0 text-danger" />
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary min-h-14 text-lg" disabled={busy}>
          <Icon name={busy ? "loading" : "signIn"} className="h-5 w-5" />
          {busy ? "Signing in" : "Sign in"}
        </button>
        <Link className="inline-flex min-h-12 items-center self-start text-base text-soft underline underline-offset-4 hover:text-white" href="/sign-in/reset">
          Forgot the password?
        </Link>
      </form>
      <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="text-base text-soft">Setting up a ring screen instead?</p>
        <Link className="btn btn-small" href="/start">
          Go to ring screen start-up
        </Link>
      </div>
    </main>
  );
}
