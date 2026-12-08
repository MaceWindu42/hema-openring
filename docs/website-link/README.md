# The website link's agreement

The club website owns the agreement. These are copies, kept here so the code can point at them.

| File | What it is |
| --- | --- |
| [`SCORING-LINK-v1.1.md`](SCORING-LINK-v1.1.md) | **The current agreement, version 1.1**, which OpenRing follows. Copied unchanged from the club website's `docs/SCORING-LINK.md` as of its commit `3bead93` (5 December 2026). It is version 1 plus optional additions: the website's class times (`GET /commitments`, section 7a), a division's schedule (`division_schedule`, section 10), a waiting match's rough time (`match.estimatedAt`), and red for `a` and blue for `b` written down. |
| [`SCORING-LINK-v1.md`](SCORING-LINK-v1.md) | Version 1, as it was before 1.1. Kept for reference: everything in it still holds, because 1.1 only adds. |
| [`PROPOSAL-v1.1-schedule.md`](PROPOSAL-v1.1-schedule.md) | OpenRing's proposal for the schedule, which the website side took into 1.1 with one addition of its own, `minutesPerMatch`. |
| [`scoring-link-example.json`](scoring-link-example.json) | The example batch of section 15, used by the tests. |

A website on version 1.0 still works with this version of OpenRing: it has no class times (its "not found" answer is taken to mean none) and it refuses the schedule once with `unknown_kind`, after which the schedule is not sent to it until the link is set up again. The made-up website in [`scripts/fake-website.mjs`](../../scripts/fake-website.mjs) speaks either version.
