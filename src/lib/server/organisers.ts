// The organisers: who may use the desk. Every organiser can do everything; a
// check-in helper only check-in, gear and Today (see src/lib/staff-roles.ts).
// Any organiser can add another person, change their role and remove them,
// but never themself, and never so that no organiser is left, so the desk
// can always be opened.
//
// Changing a password raises the organiser's signInEpoch, which signs them
// out on every computer (see organiserFromToken in auth.ts). Removing an
// organiser deletes the row, which does the same.
import type { Db, DbOrTx } from "./db";
import { HttpError } from "./http";
import { hashPassword, verifyPassword } from "./password";
import { nameProblem, passwordProblem } from "@/lib/organisers";
import { ORGANISER_ROLE, staffRole, type StaffRole } from "@/lib/staff-roles";

export interface OrganiserRow {
  id: string;
  name: string;
  role: StaffRole;
  createdAt: string;
}

const rowOf = (row: { id: string; name: string; role: string; createdAt: Date }): OrganiserRow => ({
  id: row.id,
  name: row.name,
  role: staffRole(row.role),
  createdAt: row.createdAt.toISOString(),
});

export async function listOrganisers(db: Db): Promise<OrganiserRow[]> {
  const rows = await db.staff.findMany({ orderBy: [{ createdAt: "asc" }, { name: "asc" }] });
  return rows.map(rowOf);
}

// The organiser with this sign-in name, whatever its capitals, or null.
export async function organiserByName(db: Db, name: string) {
  const wanted = name.trim().toLowerCase();
  return (await db.staff.findMany()).find((row) => row.name.toLowerCase() === wanted) ?? null;
}

function checkPassword(password: string): void {
  const problem = passwordProblem(password);
  if (problem) throw new HttpError(400, problem);
}

// "role" is an organiser unless it says a check-in helper.
export async function addOrganiser(db: Db, input: { name: string; password: string; role?: StaffRole }): Promise<OrganiserRow> {
  const problem = nameProblem(input.name);
  if (problem) throw new HttpError(400, problem);
  checkPassword(input.password);
  const name = input.name.trim();
  const passwordHash = await hashPassword(input.password);
  const row = await db.$transaction(async (tx) => {
    const taken = (await tx.staff.findMany()).some((other) => other.name.toLowerCase() === name.toLowerCase());
    if (taken) throw new HttpError(409, `Someone already signs in as ${name}. Choose another sign-in name.`);
    return tx.staff.create({ data: { name, passwordHash, role: input.role ?? ORGANISER_ROLE } });
  });
  return rowOf(row);
}

// The organisers left, for "never so that no organiser is left".
async function organiserCount(tx: DbOrTx): Promise<number> {
  return tx.staff.count({ where: { role: ORGANISER_ROLE } });
}

// "byId" is the organiser asking, who may not remove themself.
export async function removeOrganiser(db: Db, byId: string, staffId: string): Promise<void> {
  if (byId === staffId) throw new HttpError(400, "You cannot remove yourself. Ask another organiser to do it.");
  await db.$transaction(async (tx) => {
    const target = await tx.staff.findUnique({ where: { id: staffId } });
    if (!target) throw new HttpError(404, "That person has already been removed.");
    if (staffRole(target.role) === ORGANISER_ROLE && (await organiserCount(tx)) <= 1) throw new HttpError(400, "The last organiser cannot be removed.");
    await tx.staff.delete({ where: { id: staffId } });
  });
}

// Makes a person an organiser or a check-in helper. It counts on their next
// request: the role is read every time (see requireOrganiser in auth.ts).
// "byId" is the organiser asking, who may not change their own role.
export async function setRole(db: Db, byId: string, staffId: string, role: StaffRole): Promise<OrganiserRow> {
  if (byId === staffId) throw new HttpError(400, "You cannot change your own role. Ask another organiser to do it.");
  return db.$transaction(async (tx) => {
    const target = await tx.staff.findUnique({ where: { id: staffId } });
    if (!target) throw new HttpError(404, "That person has been removed.");
    if (role !== ORGANISER_ROLE && staffRole(target.role) === ORGANISER_ROLE && (await organiserCount(tx)) <= 1) {
      throw new HttpError(400, "The last organiser cannot be made a check-in helper. Make someone else an organiser first.");
    }
    return rowOf(await tx.staff.update({ where: { id: staffId }, data: { role } }));
  });
}

// Sets a new password and signs the organiser out everywhere. Answers the
// new signInEpoch, for a fresh cookie on the computer that asked.
export async function setPassword(db: Db, staffId: string, password: string): Promise<number> {
  checkPassword(password);
  const passwordHash = await hashPassword(password);
  const row = await db.staff.update({ where: { id: staffId }, data: { passwordHash, signInEpoch: { increment: 1 } } });
  return row.signInEpoch;
}

// The organiser's own change, with the password they have now.
export async function changeOwnPassword(db: Db, staffId: string, input: { current: string; password: string }): Promise<number> {
  const staff = await db.staff.findUnique({ where: { id: staffId } });
  if (!staff) throw new HttpError(401, "Sign in as the organiser first.");
  if (!(await verifyPassword(input.current, staff.passwordHash))) {
    throw new HttpError(400, "The current password is not right.");
  }
  checkPassword(input.password);
  if (input.password === input.current) throw new HttpError(400, "Choose a new password that is not the same as the current one.");
  return setPassword(db, staffId, input.password);
}
