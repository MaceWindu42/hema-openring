import packageJson from "../../package.json";

// The project's name lives here and nowhere else in the code.
// Every screen, page title and banner reads it from this file, so renaming
// the project is a change to these two lines (plus the README and LICENSE).
export const APP_NAME = "HEMA OpenRing";
export const APP_SHORT_NAME = "OpenRing";

// The version comes from package.json, so a release changes one place. The
// server installer and the ring station image carry the same number.
export const APP_VERSION: string = packageJson.version;

// The project's home, for links to its guides. A guide is never named by its
// file path on a screen: link to it with plain words instead (GuideLink in
// src/components/ui/parts.tsx). The link only works with the internet.
export const PROJECT_URL = "https://github.com/MaceWindu42/hema-openring";

// The address of one guide in the project's docs folder, such as
// guideUrl("setup/2-server.md", "the-secure-address-https").
export function guideUrl(page: string, anchor?: string): string {
  return `${PROJECT_URL}/blob/main/docs/${page}${anchor ? `#${anchor}` : ""}`;
}
