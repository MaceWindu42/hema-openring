"use client";

// "Forgot the password?": a one-time reset code made at the server itself,
// then a new password for any organiser. See src/lib/server/reset-code.ts.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { APP_NAME } from "@/lib/app";
import { ApiError, api } from "@/lib/client/api";
import { NAME_MAX, PASSWORD_HINT, PASSWORD_MAX, PASSWORD_MIN, RESET_CODE_MINUTES } from "@/lib/organisers";
import { BrandLine } from "../OpenRingMark";
import { Icon } from "../ui/icons";

function Command({ children }: { children: string }) {
  return <pre className="mt-2 whitespace-pre-wrap break-all rounded-lg border border-line bg-raised px-3 py-2 font-mono text-base">{children}</pre>;
}

// "onStick": the server has a screen of its own that can show the code.
export function ResetPasswordForm({ onStick }: { onStick: boolean }) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [screen, setScreen] = useState<{ tone: "info" | "danger"; text: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const router = useRouter();

  const showOnScreen = async () => {
    setAsking(true);
    setScreen(null);
    try {
      const answer = await api<{ until: number | null }>("/api/auth/reset/screen", { body: {} });
      setScreen({
        tone: "info",
        text:
          answer.until === null
            ? "Look at the server's own screen now. The code shows under the server address within about 10 seconds."
            : `A code made in the last ${RESET_CODE_MINUTES} minutes still works. Look for it on the server's own screen, under the server address.`,
      });
    } catch (problem) {
      setScreen({ tone: "danger", text: problem instanceof ApiError ? problem.message : "That did not work. Try again." });
    } finally {
      setAsking(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password !== again) {
      setError("The two new passwords are not the same. Type them again.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/reset", { body: { code, name, password } });
      router.replace("/desk");
      router.refresh();
    } catch (problem) {
      setError(problem instanceof ApiError ? problem.message : "That did not work. Try again.");
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-4 py-6 sm:p-8">
      <BrandLine name={APP_NAME} big />
      <h1 className="mt-6 text-3xl font-bold tracking-tight sm:text-4xl">Forgot the password?</h1>
      <p className="mt-2 text-lg text-soft">
        Someone at the server itself can make a reset code. It works once, for {RESET_CODE_MINUTES} minutes, and lets you choose a new password
        for any organiser.
      </p>

      <section className="card mt-6 flex flex-col gap-3" data-reset-how>
        <h2 className="text-xl font-bold">1. Get a reset code</h2>
        {onStick ? (
          <>
            <p className="text-base">Press the button, then read the code on the server computer&apos;s own screen, the one that shows the server address.</p>
            <div>
              <button type="button" className="btn btn-primary" onClick={showOnScreen} disabled={asking}>
                <Icon name={asking ? "loading" : "screen"} className="h-5 w-5" />
                Show a code on the server&apos;s screen
              </button>
            </div>
            {screen && (
              <p className={`notice ${screen.tone === "info" ? "notice-info" : "notice-danger"}`} role={screen.tone === "info" ? "status" : "alert"}>
                {screen.text}
              </p>
            )}
            <p className="text-base text-soft">
              Or, at the server&apos;s keyboard, sign in as openring and type:
            </p>
            <Command>sudo openring-reset-password</Command>
          </>
        ) : (
          <>
            <p className="text-base">On the computer that runs {APP_NAME}, open a terminal in the folder you started it from, and type:</p>
            <Command>docker compose exec openring openring-reset-password</Command>
            <p className="text-base text-soft">Running it without Docker? Type this in the same folder instead:</p>
            <Command>npm run reset-password</Command>
            <p className="text-base text-soft">The code shows in the terminal.</p>
          </>
        )}
      </section>

      <form className="card mt-6 flex flex-col gap-5" onSubmit={submit} data-reset-form>
        <h2 className="text-xl font-bold">2. Choose a new password</h2>
        <div>
          <label className="label" htmlFor="resetCode">
            Reset code
          </label>
          <input
            id="resetCode"
            className="field max-w-xs font-bold uppercase tracking-widest"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            autoComplete="one-time-code"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={40}
            required
          />
        </div>
        <div>
          <label className="label" htmlFor="resetName">
            Sign-in name of the organiser
          </label>
          <input id="resetName" className="field" value={name} onChange={(event) => setName(event.target.value)} autoComplete="username" autoCapitalize="none" maxLength={NAME_MAX} required />
        </div>
        <div>
          <label className="label" htmlFor="resetPassword">
            New password
          </label>
          <input
            id="resetPassword"
            className="field"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
            minLength={PASSWORD_MIN}
            maxLength={PASSWORD_MAX}
            required
          />
          <p className="hint">{PASSWORD_HINT} Write it down and keep it with the kit.</p>
        </div>
        <div>
          <label className="label" htmlFor="resetPasswordAgain">
            New password again
          </label>
          <input
            id="resetPasswordAgain"
            className="field"
            type="password"
            value={again}
            onChange={(event) => setAgain(event.target.value)}
            autoComplete="new-password"
            minLength={PASSWORD_MIN}
            maxLength={PASSWORD_MAX}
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
          <Icon name={busy ? "loading" : "key"} className="h-5 w-5" />
          {busy ? "Setting the password" : "Set the password and sign in"}
        </button>
        <p className="text-sm text-soft">That organiser is signed out on every other computer.</p>
      </form>
      <div className="mt-6">
        <Link className="btn btn-small" href="/sign-in">
          Back to sign-in
        </Link>
      </div>
    </main>
  );
}
