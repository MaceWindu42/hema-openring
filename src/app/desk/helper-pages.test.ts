// Every desk page, found on disk, opened with a check-in helper's sign-in:
// Today, Check-in and Help open, and every other page sends the helper to
// the page that says they cannot open it. A new page is organisers only
// unless it asks for helpers (see requireOrganiserPage in
// src/lib/server/auth-pages.ts). The pages are called as the server calls
// them, with Next.js's cookies and redirects stood in for.
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { HELPER_ROLE } from "@/lib/staff-roles";
import { organiserCookie, ORGANISER_COOKIE } from "@/lib/server/auth";
import { closeDb } from "@/lib/server/db";
import { addOrganiser } from "@/lib/server/organisers";
import { freshDemo } from "@/test/helpers";

// The sign-in cookie the page's request carries.
const jar = vi.hoisted(() => ({ value: null as string | null }));

class Redirected extends Error {
  constructor(readonly to: string) {
    super(`redirect to ${to}`);
  }
}

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "openring_organiser" && jar.value ? { name, value: jar.value } : undefined) }),
  headers: async () => new Headers({ host: "scores.test" }),
}));

vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  redirect: (to: string) => {
    throw new Redirected(to);
  },
}));

const DESK = path.resolve(import.meta.dirname);
const HELPER_PAGES = new Set(["", "check-in", "help", "help/cards", "help/guide/[name]", "not-allowed"]);

// Every page.tsx under src/app/desk, as its folder.
function deskPages(): string[] {
  const found: string[] = [];
  const walk = (folder: string) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === "page.tsx") found.push(path.relative(DESK, folder).split(path.sep).join("/"));
    }
  };
  walk(DESK);
  return found.sort();
}

async function open(page: string): Promise<string> {
  const loaded = (await import(/* @vite-ignore */ `@/app/desk/${page ? `${page}/` : ""}page`)) as { default: (props: unknown) => Promise<unknown> };
  const ruleSetId = page === "rulesets/[id]" ? "x" : "demo-division";
  try {
    await loaded.default({ params: Promise.resolve({ id: ruleSetId }), searchParams: Promise.resolve({}) });
    return "opened";
  } catch (problem) {
    if (problem instanceof Redirected) return problem.to;
    // A page that opened but found no such division or rule set.
    if (problem instanceof Error && /NEXT_HTTP_ERROR_FALLBACK;404|NEXT_NOT_FOUND/.test(problem.message + String((problem as { digest?: string }).digest))) return "opened";
    throw problem;
  }
}

let helper: string;
let organiser: string;

beforeEach(async () => {
  const db = await freshDemo();
  const staff = await db.staff.findFirstOrThrow();
  const robin = await addOrganiser(db, { name: "Robin", password: "made up door password", role: HELPER_ROLE });
  const value = (setCookie: string) => decodeURIComponent(setCookie.split(";")[0].slice(ORGANISER_COOKIE.length + 1));
  helper = value(organiserCookie(robin.id));
  organiser = value(organiserCookie(staff.id));
});

afterAll(async () => {
  await closeDb();
});

describe("the desk's pages", () => {
  it("are all found", () => {
    const pages = deskPages();
    expect(pages).toEqual(expect.arrayContaining(["", "check-in", "settings", "division/[id]", "not-allowed"]));
    expect(pages.length).toBeGreaterThanOrEqual(20);
  });

  it("open Today, Check-in and Help for a check-in helper, and send them away from every other", async () => {
    jar.value = helper;
    for (const page of deskPages()) {
      expect(await open(page), page || "today").toBe(HELPER_PAGES.has(page) ? "opened" : "/desk/not-allowed");
    }
  });

  it("all open for an organiser, but the helpers' refusal page sends them to Today", async () => {
    jar.value = organiser;
    for (const page of deskPages()) {
      expect(await open(page), page || "today").toBe(page === "not-allowed" ? "/desk" : "opened");
    }
  });

  it("send someone not signed in to sign in", async () => {
    jar.value = null;
    for (const page of deskPages()) {
      expect(await open(page), page || "today").toBe("/sign-in");
    }
  });
});
