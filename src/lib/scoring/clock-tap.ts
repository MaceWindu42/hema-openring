// Start clock and Stop clock sit in the same place on the scorekeeper's
// screen, one replacing the other. A quick double tap, or a touchscreen
// that reports one touch twice, would therefore start the clock and stop it
// again (or stop it and start it again), leaving it the opposite of what the
// referee called. So a tap on either button this soon after the last one
// that changed the clock is ignored. A real halt straight after "fight", or
// a restart straight after a halt, takes far longer than this.
export const CLOCK_TAP_GUARD_MS = 500;

// Whether a tap on the clock button at `now` should count, given when the
// last counted tap was (null for none). Both times from the same clock, in
// milliseconds. A clock that went backwards counts the tap rather than
// locking the button.
export function clockTapCounts(lastTapAt: number | null, now: number): boolean {
  if (lastTapAt === null || now < lastTapAt) return true;
  return now - lastTapAt >= CLOCK_TAP_GUARD_MS;
}
