"use client";

// Settings, Backup: putting a backup copy back. The organiser chooses the
// file, the page says what is in it and what will happen, and the organiser
// types the current event's code to put it back. See
// src/lib/server/restore.ts.
import { useRef, useState } from "react";
import { HEAVY_TIMEOUT_MS, NO_ANSWER, TAKING_LONGER } from "@/lib/client/api";
import { clockAt, clockText, localDate, shortDateText } from "@/lib/event-days";
import type { BackupSummary, CheckedUpload, RestoreResult } from "@/lib/server/restore";
import { Button, ButtonLink, Card } from "../ui/parts";

const ADDRESS = "/api/desk/restore";

type Message = { tone: "good" | "warn"; text: string };

async function send<T>(init: RequestInit): Promise<T> {
  const controller = new AbortController();
  let gaveUp = false;
  const timer = setTimeout(() => {
    gaveUp = true;
    controller.abort();
  }, HEAVY_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(ADDRESS, { ...init, credentials: "same-origin", cache: "no-store", signal: controller.signal });
  } catch {
    throw new Error(gaveUp ? TAKING_LONGER : NO_ANSWER);
  } finally {
    clearTimeout(timer);
  }
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok) throw new Error(data?.error ?? "Something went wrong. Try again.");
  if (!data) throw new Error("Something went wrong. Try again.");
  return data;
}

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

function listOf(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function datesText(backup: BackupSummary): string {
  if (backup.dates.length === 0) return "No dates set in it";
  if (backup.dates.length === 1) return shortDateText(backup.dates[0]);
  return `${shortDateText(backup.dates[0])} to ${shortDateText(backup.dates[backup.dates.length - 1])}`;
}

function madeText(backup: BackupSummary, hour24: boolean): string {
  if (backup.madeAt) return `${shortDateText(backup.madeAt.date)}, ${clockText(backup.madeAt.time, hour24)}`;
  if (backup.newestChangeAt !== null) {
    return `Not in the file's name. The newest change in it is from ${shortDateText(localDate(backup.newestChangeAt, backup.zone))}, ${clockAt(backup.newestChangeAt, backup.zone, hour24)}.`;
  }
  return "Not known";
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-2 sm:grid-cols-[12rem_1fr] sm:gap-4">
      <dt className="text-soft">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

export function RestoreBackup({ hour24, children }: { hour24: boolean; children?: React.ReactNode }) {
  const [checked, setChecked] = useState<CheckedUpload | null>(null);
  const [fileName, setFileName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"checking" | "restoring" | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [done, setDone] = useState<RestoreResult | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const choose = async (file: File | undefined) => {
    if (input.current) input.current.value = "";
    if (!file) return;
    setBusy("checking");
    setMessage(null);
    setChecked(null);
    setDone(null);
    setCode("");
    setFileName(file.name);
    try {
      setChecked(
        await send<CheckedUpload>({
          method: "PUT",
          headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) },
          body: file,
        }),
      );
    } catch (problem) {
      setMessage({ tone: "warn", text: problem instanceof Error ? problem.message : NO_ANSWER });
    } finally {
      setBusy(null);
    }
  };

  const cancel = async () => {
    const upload = checked?.upload;
    setChecked(null);
    setCode("");
    setMessage(null);
    if (upload) await send({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "cancel", upload }) }).catch(() => undefined);
  };

  const restore = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!checked) return;
    setBusy("restoring");
    setMessage(null);
    try {
      const result = await send<RestoreResult>({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore", upload: checked.upload, eventCode: code, fileName }),
      });
      setDone(result);
      setChecked(null);
      setCode("");
    } catch (problem) {
      setMessage({ tone: "warn", text: problem instanceof Error ? problem.message : NO_ANSWER });
    } finally {
      setBusy(null);
    }
  };

  const backup = checked?.backup;
  const current = checked?.current;

  return (
    <Card title="Restore from a backup" description="Put a backup copy back in place of everything on this server, for example after swapping the server's drive. You can check what is in the file before anything changes." data-restore>
      {!checked && (
        <label className={`btn cursor-pointer ${busy ? "opacity-40" : ""}`}>
          {busy === "checking" ? "Checking the backup" : "Choose a backup file"}
          <input ref={input} type="file" accept=".db,.sqlite,.sqlite3,application/vnd.sqlite3,application/octet-stream" className="sr-only" disabled={busy !== null} data-restore-input onChange={(event) => choose(event.target.files?.[0])} />
        </label>
      )}

      {message && (
        <p className="notice notice-warn mt-3" role="alert" data-restore-message>
          {message.text}
        </p>
      )}

      {done && (
        <div className="notice notice-good mt-3 flex flex-col gap-2" role="status" data-restore-done>
          <p>
            The backup is back in place: <span className="font-semibold">{done.backup.eventName}</span>.
            {done.upgraded ? " It was brought up to date for this version of OpenRing." : ""}
          </p>
          <p>
            What was on the server before is kept in the data folder as <span className="break-all font-semibold">{done.safetyCopy}</span> (on the ready-made server stick the data folder is /opt/openring/data).
          </p>
          <p>Screens pick the restored event up by themselves within a few seconds.</p>
          <div>
            {done.backup.staysSignedIn ? (
              <ButtonLink href="/desk">Go to Today</ButtonLink>
            ) : (
              <ButtonLink href="/sign-in">Sign in with a password from the backup</ButtonLink>
            )}
          </div>
        </div>
      )}

      {backup && current && (
        <form className="flex flex-col gap-4" onSubmit={restore} data-restore-confirm>
          <dl className="divide-y divide-line" data-restore-summary>
            <Row label="File">{backup.fileName || fileName}</Row>
            <Row label="Event">
              <span className="font-semibold">{backup.eventName}</span>
            </Row>
            <Row label="Dates">{datesText(backup)}</Row>
            <Row label="Backup made">{madeText(backup, hour24)}</Row>
            <Row label="In it">
              <span className="digits">
                {plural(backup.divisions, "division")}, {plural(backup.people, "person", "people")}, {plural(backup.finishedMatches, "finished match", "finished matches")}
              </span>
            </Row>
            <Row label="Data version">
              <span className="digits">{backup.dataVersion}</span>
              {backup.dataVersion === backup.serverDataVersion
                ? ", the same as this server."
                : `. This server is on ${backup.serverDataVersion}: the backup is from an older version of OpenRing and is brought up to date when it is put back, which is normal.`}
            </Row>
          </dl>

          {current.ringsScoring.length > 0 && (
            <p className="notice notice-warn" role="alert" data-restore-live>
              {current.ringsScoring.length === 1 ? `Ring ${current.ringsScoring[0]} is` : `Rings ${listOf(current.ringsScoring.map(String))} are`} scoring a match right now. Wait until{" "}
              {current.ringsScoring.length === 1 ? "it has" : "they have"} finished, or what is being scored is lost.
            </p>
          )}

          <div className="notice notice-info flex flex-col gap-2" data-restore-what>
            <p>
              <span className="font-semibold">Everything on this server now is replaced by the backup</span>
              {current.eventName ? ` (now: ${current.eventName})` : ""}. Anything entered after the backup was made is lost: results, people, check-ins and changes at the desk.
            </p>
            <p>A safety copy of what is there now is kept in the server&apos;s data folder, named scoring-before-restore with today&apos;s date and time.</p>
            <p>
              {backup.staysSignedIn
                ? "You stay signed in."
                : `You will need to sign in again, with an organiser name and password from the backup${backup.organisers.length > 0 ? `: ${listOf(backup.organisers)}` : ""}.`}
            </p>
            <p>
              {backup.screens === 0
                ? "No screen had entered the event code when the backup was made, so every screen asks for it:"
                : `${plural(backup.screens, "screen")} had entered the event code when the backup was made: ${backup.screens === 1 ? "it carries" : "they carry"} on by themselves. Any other screen asks for the code:`}{" "}
              {backup.sameCode ? "it is the same code as now." : <>the backup&apos;s code is <span className="digits font-semibold">{backup.eventCode}</span>.</>}
            </p>
          </div>

          <div className="max-w-sm">
            <label className="label" htmlFor="restoreCode">
              Type the current event code to confirm
            </label>
            <input id="restoreCode" className="field" value={code} onChange={(event) => setCode(event.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} required data-restore-code />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="danger" icon="undo" disabled={busy !== null || !code.trim()} data-restore-go>
              {busy === "restoring" ? "Putting the backup back" : "Restore this backup"}
            </Button>
            <Button variant="quiet" disabled={busy !== null} onClick={cancel}>
              Cancel
            </Button>
          </div>
        </form>
      )}
      {children && <div className="mt-4">{children}</div>}
    </Card>
  );
}
