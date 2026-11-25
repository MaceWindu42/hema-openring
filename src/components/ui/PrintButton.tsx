"use client";

// Opens the browser's print window for the page, which prints with the
// clean print look in src/app/globals.css (no menu, black on white).
import { Button } from "./parts";

export function PrintButton({ label = "Print" }: { label?: string }) {
  return <Button onClick={() => window.print()}>{label}</Button>;
}
