// Runs once when the server starts. Makes sure every request is counted under
// the address it really came from, and starts the background sender of the
// website link (src/lib/server/website-link/sender.ts), which does nothing
// at all until an organiser sets the link up and turns it on.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startRealAddresses } = await import("./lib/server/real-address");
  startRealAddresses();
  const { startWebsiteLink } = await import("./lib/server/website-link/sender");
  startWebsiteLink();
}
