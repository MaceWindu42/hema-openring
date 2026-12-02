// The rules for organiser sign-ins, shared by the server and the pages:
// setup, adding an organiser, changing a password and resetting one all ask
// for the same.

export const NAME_MAX = 60;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 200;

// How long a reset code made at the server works, in minutes.
export const RESET_CODE_MINUTES = 15;

export const PASSWORD_HINT = `At least ${PASSWORD_MIN} characters.`;

// What is wrong with a new password, or null when it will do.
export function passwordProblem(password: string): string | null {
  if (password.length < PASSWORD_MIN) return `The password needs at least ${PASSWORD_MIN} characters.`;
  if (password.length > PASSWORD_MAX) return "The password is too long.";
  return null;
}

// What is wrong with a sign-in name, or null. The name is trimmed first.
export function nameProblem(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Choose a sign-in name.";
  if (trimmed.length > NAME_MAX) return "The sign-in name is too long.";
  return null;
}

// A reset code as typed: capitals, with spaces and dashes left out, so
// "abcd efgh" and "ABCD-EFGH" are the same code.
export function normaliseResetCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}
