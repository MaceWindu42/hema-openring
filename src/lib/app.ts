import packageJson from "../../package.json";

// The project's name lives here and nowhere else in the code.
// Every screen, page title and banner reads it from this file, so renaming
// the project is a change to these two lines (plus the README and LICENSE).
export const APP_NAME = "HEMA OpenRing";
export const APP_SHORT_NAME = "OpenRing";

// The version comes from package.json, so a release changes one place. The
// server installer and the ring station image carry the same number.
export const APP_VERSION: string = packageJson.version;

// The project's home. A guide is never named by its file path on a screen:
// link to it with plain words instead (GuideLink in
// src/components/ui/parts.tsx).
export const PROJECT_URL = "https://github.com/MaceWindu42/hema-openring";

// The address of one guide on the project's website, such as
// guideUrl("setup/2-server.md", "the-secure-address-https"). It only works
// with the internet: signed-in screens use guideHref instead.
export function guideUrl(page: string, anchor?: string): string {
  return `${PROJECT_URL}/blob/main/docs/${page}${anchor ? `#${anchor}` : ""}`;
}

// The guides that ship with the server and can be read on it, with no
// internet. Only these are ever read from the docs folder: "slug" is the
// address, "file" the path under docs/. The server image copies the same
// files (next.config.ts and Dockerfile).
export interface Guide {
  slug: string;
  file: string;
  title: string;
}

export const GUIDES: readonly Guide[] = [
  { slug: "first-tournament", file: "FIRST-TOURNAMENT.md", title: "Running your first tournament" },
  { slug: "user-guide", file: "USER-GUIDE.md", title: "The user guide" },
  { slug: "easy-install", file: "setup/0-easy-install.md", title: "Setup: the easy way, ready-made images" },
  { slug: "shopping-list", file: "setup/1-shopping-list.md", title: "Setup: shopping list" },
  { slug: "server", file: "setup/2-server.md", title: "Setup: the server" },
  { slug: "network", file: "setup/3-network.md", title: "Setup: the network" },
  { slug: "ring-stations", file: "setup/4-ring-stations.md", title: "Setup: ring stations" },
  { slug: "screens-and-phones", file: "setup/5-screens-and-phones.md", title: "Setup: overview screens and phones" },
  { slug: "rack-and-packing", file: "setup/6-rack-and-packing.md", title: "Setup: rack, cases and packing" },
  { slug: "event-day", file: "setup/7-event-day.md", title: "Setup: event day" },
  { slug: "updates-and-backups", file: "setup/8-updates-and-backups.md", title: "Setup: updates and backups" },
];

export const GUIDE_BASE = "/desk/help/guide";

// Where a guide is read on this server. A page that is not one of the
// guides above is only on the project's website.
export function guideHref(page: string, anchor?: string): string {
  const guide = GUIDES.find((item) => item.file === page);
  if (!guide) return guideUrl(page, anchor);
  return `${GUIDE_BASE}/${guide.slug}${anchor ? `#${anchor}` : ""}`;
}
