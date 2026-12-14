# Notes for coding agents

## House rules

- Never use an em dash or an en dash anywhere: code, comments, screen text, docs or commit messages. Use a colon, a comma or a full stop.
- Never write a real club's name into the code. Invented names only, and only in the try-it data.
- Screen text is for staff who are not technical: plain words, sentence case, and say what happens next.
- The project's name lives in `src/lib/app.ts` and nowhere else in the code.
- Screens must work at 1280 by 800 and at 375px wide with no sideways scrolling. Touch targets are at least 48px.
- Exchanges are append-only. An undo is a new entry. Scores are worked out by `src/lib/scoring/score.ts`, never stored as totals.
- A rule set is settings, not code. A new scoring style should be a new rule set file and, at most, a new setting in `src/lib/scoring/ruleset-schema.ts`.
- What the public may see is decided in `src/lib/server/public-state.ts`, field by field. Never copy a database row into it, and never add a private note, a penalty or clock reason, or anything about a person beyond name and club. A test lists every field name it may contain.
- The rehearsal division is never public. Any new reader of divisions, matches or people outside the ring's own screens leaves it out with the filters in `src/lib/server/rehearsal-filter.ts`.
- Which match a ring is on is decided by `pickCurrent` in `src/lib/queue.ts`, for the server and the scorekeeper page alike. Do not work it out anywhere else.
- A bundled rule set is never edited in place: change the file and raise its `version`.
- Bash heredocs with apostrophes fail in Git Bash on Windows. Write files with an editor tool or a small script file.
- The ready-made server stick and ring station images are built from `installer/` (see `installer/README.md`). Shell scripts there must pass `sh installer/pi/test/run-tests.sh` (shellcheck and the window placement test); the server stick is tested with `sh installer/pc/test/run-vm-tests.sh`. Never commit anything from `installer/out/`.
- Keep `README.md` short: what OpenRing is, the quick start and the table of guides. Detail goes in `docs/`: how to use a feature in `docs/USER-GUIDE.md`, what was checked in `docs/TESTING.md`, what is missing in `docs/ROADMAP.md`, code notes in `docs/DEVELOPING.md`, hardware and setup in `docs/setup/`.

## Next.js

This project uses a recent Next.js whose APIs and conventions may differ from what you remember. Before using a Next.js API you are not sure of, read the matching guide in `node_modules/next/dist/docs/`. Heed deprecation notices.

Next.js would normally write its own block into this file. That is switched off (`agentRules: false` in `next.config.ts`) because this file is kept by hand.
