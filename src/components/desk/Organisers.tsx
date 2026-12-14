"use client";

// The Organisers tab on the desk: changing your own password, and who else
// may use the desk, each as an organiser (everything) or a check-in helper
// (check-in, gear and Today). Any organiser can add someone, change their
// role or remove them, but not themself, and never the last organiser. See
// src/lib/server/organisers.ts.
import { useEffect, useState } from "react";
import { ApiError, api } from "@/lib/client/api";
import { NAME_MAX, PASSWORD_HINT, PASSWORD_MAX, PASSWORD_MIN, RESET_CODE_MINUTES } from "@/lib/organisers";
import type { OrganiserRow } from "@/lib/server/organisers";
import { HELPER_ROLE, ORGANISER_ROLE, STAFF_ROLES, roleLabel, type StaffRole } from "@/lib/staff-roles";
import { Badge, Button, Card, HowThisWorks } from "../ui/parts";

const ADDRESS = "/api/desk/organisers";

type Answer = { me: string; organisers: OrganiserRow[] };
type Message = { tone: "good" | "warn"; text: string };

function Notice({ message }: { message: Message | null }) {
  if (!message) return null;
  return (
    <p className={`notice ${message.tone === "good" ? "notice-good" : "notice-warn"}`} role={message.tone === "good" ? "status" : "alert"}>
      {message.text}
    </p>
  );
}

export function Organisers() {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [loadProblem, setLoadProblem] = useState<string | null>(null);

  useEffect(() => {
    let stop = false;
    api<Answer>(ADDRESS)
      .then((data) => {
        if (!stop) setAnswer(data);
      })
      .catch((problem) => {
        if (!stop) setLoadProblem(problem instanceof ApiError ? problem.message : "The list of organisers could not be loaded. Reload the page.");
      });
    return () => {
      stop = true;
    };
  }, []);

  if (!answer) {
    return (
      <Card title="Organisers" aria-busy={loadProblem ? undefined : "true"}>
        <p className="text-base text-soft">{loadProblem ?? "Loading."}</p>
      </Card>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <OwnPassword />
      <OrganiserList answer={answer} onChange={setAnswer} />
    </div>
  );
}

// Also on Check-in for a check-in helper, who cannot open Settings.
export function OwnPassword() {
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password !== again) {
      setMessage({ tone: "warn", text: "The two new passwords are not the same. Type them again." });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await api(ADDRESS, { body: { action: "password", current, password } });
      setCurrent("");
      setPassword("");
      setAgain("");
      setMessage({ tone: "good", text: "Your password is changed. Every other computer you were signed in on is signed out." });
    } catch (problem) {
      setMessage({ tone: "warn", text: problem instanceof ApiError ? problem.message : "That did not work. Try again." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Your password" description={`${PASSWORD_HINT} Changing it signs you out on every other computer.`}>
      <form className="flex flex-col gap-4" onSubmit={save} data-own-password>
        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <label className="label" htmlFor="currentPassword">
              Current password
            </label>
            <input id="currentPassword" className="field" type="password" value={current} onChange={(event) => setCurrent(event.target.value)} autoComplete="current-password" maxLength={PASSWORD_MAX} required />
          </div>
          <div>
            <label className="label" htmlFor="newPassword">
              New password
            </label>
            <input id="newPassword" className="field" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} required />
          </div>
          <div>
            <label className="label" htmlFor="newPasswordAgain">
              New password again
            </label>
            <input id="newPasswordAgain" className="field" type="password" value={again} onChange={(event) => setAgain(event.target.value)} autoComplete="new-password" minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} required />
          </div>
        </div>
        <Notice message={message} />
        <div>
          <Button type="submit" variant="primary" icon="key" disabled={busy}>
            {busy ? "Changing" : "Change my password"}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function OrganiserList({ answer, onChange }: { answer: Answer; onChange: (answer: Answer) => void }) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<StaffRole>(ORGANISER_ROLE);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  const send = async (body: Record<string, unknown>, done: string): Promise<boolean> => {
    setBusy(true);
    setMessage(null);
    try {
      onChange(await api<Answer>(ADDRESS, { body }));
      setMessage({ tone: "good", text: done });
      return true;
    } catch (problem) {
      setMessage({ tone: "warn", text: problem instanceof ApiError ? problem.message : "That did not work. Try again." });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    const added = name.trim();
    const done =
      role === HELPER_ROLE
        ? `${added} can now sign in as a check-in helper. Tell them the password: they can change it on Check-in.`
        : `${added} can now sign in. Tell them the password: they can change it here.`;
    if (await send({ action: "add", name, password, role }, done)) {
      setName("");
      setPassword("");
      setRole(ORGANISER_ROLE);
    }
  };

  const changeRole = (row: OrganiserRow, to: StaffRole) => {
    const question =
      to === HELPER_ROLE
        ? `Make ${row.name} a check-in helper? From their next tap they can only use Check-in and see Today.`
        : `Make ${row.name} an organiser? They can then use the whole desk.`;
    if (!window.confirm(question)) return;
    void send({ action: "role", staffId: row.id, role: to }, `${row.name} is now ${to === HELPER_ROLE ? "a check-in helper" : "an organiser"}.`);
  };

  const remove = (row: OrganiserRow) => {
    if (!window.confirm(`Remove ${row.name}? They are signed out at once and can no longer open the desk.`)) return;
    void send({ action: "remove", staffId: row.id }, `${row.name} is removed.`);
  };

  // The last organiser can be neither removed nor made a check-in helper.
  const lastOrganiser = answer.organisers.filter((row) => row.role === ORGANISER_ROLE).length <= 1;
  return (
    <Card
      title="Organisers and check-in helpers"
      description="An organiser can use the whole desk. A check-in helper can only use Check-in (people and gear) and see Today. Each signs in with their own name and password."
    >
      <ul className="flex flex-col divide-y divide-line" data-organisers>
        {answer.organisers.map((row) => {
          const isLast = row.role === ORGANISER_ROLE && lastOrganiser;
          return (
            <li key={row.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3" data-staff-role={row.role}>
              <p className="min-w-0 flex-1 basis-40 break-words">
                <span className="font-semibold">{row.name}</span>
                <span className="block text-sm text-soft">{roleLabel(row.role)}</span>
              </p>
              {row.id === answer.me ? (
                <Badge tone="info">You</Badge>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Button
                    small
                    disabled={busy || isLast}
                    title={isLast ? "The last organiser cannot be made a check-in helper." : undefined}
                    onClick={() => changeRole(row, row.role === ORGANISER_ROLE ? HELPER_ROLE : ORGANISER_ROLE)}
                  >
                    {row.role === ORGANISER_ROLE ? "Make a check-in helper" : "Make an organiser"}
                  </Button>
                  <Button small variant="danger" disabled={busy || isLast} onClick={() => remove(row)}>
                    Remove
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <form className="mt-4 flex flex-col gap-4 rounded-xl border border-line p-4" onSubmit={add} data-add-organiser>
        <p className="label">Add a person</p>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="text-sm text-soft" htmlFor="organiserName">
              Sign-in name
            </label>
            <input id="organiserName" className="field" value={name} onChange={(event) => setName(event.target.value)} maxLength={NAME_MAX} autoComplete="off" autoCapitalize="none" required />
          </div>
          <div>
            <label className="text-sm text-soft" htmlFor="organiserPassword">
              Starting password
            </label>
            <input id="organiserPassword" className="field" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} required />
            <p className="hint">{PASSWORD_HINT} Tell them it, and they can change it themselves once signed in.</p>
          </div>
        </div>
        <fieldset className="flex flex-col gap-2" data-add-role>
          <legend className="text-sm text-soft">What they can do</legend>
          {STAFF_ROLES.map((item) => (
            <label key={item.id} className="flex min-h-12 items-center gap-3 rounded-xl border border-line px-3 py-2">
              <input type="radio" name="organiserRole" value={item.id} checked={role === item.id} onChange={() => setRole(item.id)} className="h-5 w-5" />
              <span>{item.label}</span>
            </label>
          ))}
        </fieldset>
        <div>
          <Button type="submit" icon="check" disabled={busy}>
            {role === HELPER_ROLE ? "Add this check-in helper" : "Add this organiser"}
          </Button>
        </div>
      </form>

      <div className="mt-3 flex flex-col gap-3">
        <Notice message={message} />
        <HowThisWorks>
          <p>
            Nobody can remove themself or change their own role, and the last organiser can be neither removed nor made a check-in helper, so
            someone can always open the whole desk.
          </p>
          <p>
            Give each volunteer at the door their own check-in helper sign-in rather than an organiser&apos;s, so a phone at the door cannot change
            divisions, matches or settings. A change of role counts from their next tap. A check-in helper changes their own password at the
            bottom of Check-in.
          </p>
          <p>
            Removing an organiser, or changing their password, signs them out on every computer at once. If every organiser forgets their
            password, someone at the server itself can make a reset code: on the sign-in page, choose Forgot the password? The code works once,
            for {RESET_CODE_MINUTES} minutes.
          </p>
        </HowThisWorks>
      </div>
    </Card>
  );
}
