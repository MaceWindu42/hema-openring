"use client";

// Only when the outermost layout itself breaks, so this page brings its own
// html, body and styles, and uses the device's own font.
import { useEffect } from "react";
import { PageProblem, problemCode } from "@/components/ui/PageProblem";
import "./globals.css";

export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <title>This page stopped working</title>
        <PageProblem path={typeof window === "undefined" ? "/" : window.location.pathname} retry={retry} code={problemCode(error)} />
      </body>
    </html>
  );
}
