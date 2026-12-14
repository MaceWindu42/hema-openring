// Who may do what at the desk, shared by the server and the pages.
//
// An organiser can do everything. A check-in helper (a volunteer's phone at
// the door) can only check people in, check their gear, read Today and the
// help, and change their own password. The server refuses everything else
// (see requireOrganiser and requireDeskUser in src/lib/server/auth.ts); the
// menu only hides it.

export const ORGANISER_ROLE = "organiser";
export const HELPER_ROLE = "check-in";

export type StaffRole = typeof ORGANISER_ROLE | typeof HELPER_ROLE;

export const STAFF_ROLES: { id: StaffRole; label: string; short: string }[] = [
  { id: ORGANISER_ROLE, label: "Organiser (everything)", short: "Organiser" },
  { id: HELPER_ROLE, label: "Check-in helper (check-in, gear and Today only)", short: "Check-in helper" },
];

// The role stored for a person. Anything this version does not know counts
// as a check-in helper, the role that can do the least.
export function staffRole(value: string | null | undefined): StaffRole {
  return value === ORGANISER_ROLE ? ORGANISER_ROLE : HELPER_ROLE;
}

export function roleLabel(role: StaffRole): string {
  return STAFF_ROLES.find((item) => item.id === role)?.short ?? "Check-in helper";
}

// What the server answers a check-in helper who asks for anything else.
export const HELPER_REFUSED = "A check-in helper cannot do this. Ask an organiser.";

// The desk pages a check-in helper may open: Today, Check-in and Help.
// Every other desk page sends them to /desk/not-allowed.
export function helperMayOpen(href: string): boolean {
  const path = href.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  return path === "/desk" || path === "/desk/check-in" || path === "/desk/help" || path.startsWith("/desk/help/") || path === "/desk/not-allowed";
}
