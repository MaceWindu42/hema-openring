"use client";

// What every desk page that shows the event's picture shares: the latest
// desk data, kept fresh every few seconds, and "act", which sends one
// action to the desk's address and shows what happened.
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api, poll } from "@/lib/client/api";
import { StillWorking } from "@/lib/client/still-working";
import type { DeskData } from "@/lib/server/desk";
import { Button } from "../ui/parts";

export type Message = { tone: "good" | "warn"; text: string };
export type Act = (body: Record<string, unknown>, options?: { confirm?: string }) => Promise<boolean>;

export interface DeskSection {
  data: DeskData;
  act: Act;
  busy: boolean;
}

export function useDesk(initial: DeskData) {
  const [data, setData] = useState(initial);
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const router = useRouter();

  // Keep the device list and live scores fresh. The desk sends back the
  // fingerprint of what it has, so an idle desk gets a short "nothing new"
  // answer instead of the whole picture every few seconds.
  useEffect(() => {
    let etag: string | null = null;
    const timer = setInterval(async () => {
      if (busyRef.current || document.hidden) return;
      try {
        const answer = await poll<DeskData>("/api/desk", etag, { timeoutMs: 5000 });
        etag = answer.etag;
        if (busyRef.current) return;
        if (answer.changed) setData(answer.data);
        else if (answer.serverNow !== null) {
          const serverNow = answer.serverNow;
          setData((now) => ({ ...now, serverNow }));
        }
      } catch (problem) {
        if (problem instanceof ApiError && problem.status === 401) router.replace("/sign-in");
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [router]);

  const act: Act = useCallback(
    async (body, options) => {
      if (options?.confirm && !window.confirm(options.confirm)) return false;
      busyRef.current = true;
      setBusy(true);
      try {
        const result = await api<{ message: string | null; data: DeskData }>("/api/desk", { body, heavy: true });
        setData(result.data);
        setMessage(result.message ? { tone: "good", text: result.message } : null);
        return true;
      } catch (problem) {
        if (problem instanceof ApiError && problem.status === 401) {
          router.replace("/sign-in");
          return false;
        }
        setMessage({ tone: "warn", text: problem instanceof ApiError ? problem.message : "That did not work. Try again." });
        return false;
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [router],
  );

  // Passes a person's gear for a division from the desk, after a ring sent
  // them to the gear table, so their matches can go ahead.
  const passGear = useCallback(
    async (personId: string, divisionId: string) => {
      busyRef.current = true;
      setBusy(true);
      try {
        const result = await api<{ message: string }>("/api/desk/check-in", { body: { action: "gear", personId, divisionId, status: "passed" }, timeoutMs: 20_000 });
        setData(await api<DeskData>("/api/desk", { timeoutMs: 10_000 }));
        setMessage({ tone: "good", text: result.message });
      } catch (problem) {
        if (problem instanceof ApiError && problem.status === 401) router.replace("/sign-in");
        else setMessage({ tone: "warn", text: problem instanceof ApiError ? problem.message : "That did not work. Try again." });
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [router],
  );

  return { data, setData, message, setMessage, busy, act, passGear };
}

// What happened after an action, held at the top of the page until read,
// and the "still working" line on a slow computer.
export function DeskNotice({ message, onClose, busy }: { message: Message | null; onClose: () => void; busy: boolean }) {
  return (
    <>
      <StillWorking busy={busy} />
      {message && (
        <div
          className={`notice sticky top-20 z-10 flex items-start justify-between gap-3 bg-panel ${message.tone === "good" ? "notice-good" : "notice-warn"}`}
          role={message.tone === "warn" ? "alert" : "status"}
        >
          <p className="min-w-0 break-words">{message.text}</p>
          <Button small className="shrink-0" onClick={onClose}>
            OK
          </Button>
        </div>
      )}
    </>
  );
}
