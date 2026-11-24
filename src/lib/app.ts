import packageJson from "../../package.json";

// The project's name lives here and nowhere else in the code.
// Every screen, page title and banner reads it from this file, so renaming
// the project is a change to these two lines (plus the README and LICENSE).
export const APP_NAME = "HEMA OpenRing";
export const APP_SHORT_NAME = "OpenRing";

// The version comes from package.json, so a release changes one place. The
// server installer and the ring station image carry the same number.
export const APP_VERSION: string = packageJson.version;
