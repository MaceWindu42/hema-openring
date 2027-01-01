"use client";

// Shown when a page breaks, in place of the framework's own bare message.
// A ring or wall screen has nobody with a mouse beside it, so it keeps
// trying by itself: it asks whether the server answers, and only then loads
// the page afresh. Loading it while the server is off would leave the
// browser's own error page, which never comes back without help.
import { useEffect, useState } from "react";
import { PROBLEM_TEXT, problemPlace, SCREEN_RETRY_MS } from "@/lib/page-problem";
import { Button, ButtonLink } from "./parts";

export function PageProblem({ path, retry, code }: { path: string; retry: () => void; code?: string }) {
  const place = problemPlace(path);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (place !== "screen") return;
    const timer = setInterval(async () => {
      try {
        const answer = await fetch("/api/server-health", { cache: "no-store" });
        if (answer.ok) window.location.reload();
      } catch {
        // The server is off or out of reach: ask again next time.
      }
    }, SCREEN_RETRY_MS);
    return () => clearInterval(timer);
  }, [place]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col justify-center gap-5 px-4 py-6 sm:p-8">
      <div role="alert">
        <h1 className="text-3xl font-bold sm:text-4xl">This page stopped working</h1>
        <p className="mt-3 text-xl text-soft">{PROBLEM_TEXT[place]}</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button
          variant="primary"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            retry();
            setTimeout(() => setBusy(false), 2000);
          }}
        >
          {busy ? "Trying again" : "Try again"}
        </Button>
        {place === "desk" && <ButtonLink href="/desk">Open Today</ButtonLink>}
        {place === "other" && <ButtonLink href="/">Open the first page</ButtonLink>}
      </div>
      {code && <p className="text-base text-soft">If you report this, give this number: {code}</p>}
    </main>
  );
}

// The number that matches this problem in the server's own log.
export function problemCode(error: unknown): string | undefined {
  return error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : undefined;
}
