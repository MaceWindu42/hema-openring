# Design rules

How every OpenRing screen looks, so a new page matches the rest without guessing. The values live in [`src/app/globals.css`](../src/app/globals.css); the shared pieces that use them are in [`src/components/ui`](../src/components/ui). Change a value in both places together.

There is one dark look. It reads in a bright gym and on a TV across a hall, so there is no light theme.

## Three settings

| Setting | Where | Read from | Type steps |
| --- | --- | --- | --- |
| Desk and phone | organiser desk, setup, sign-in, live page | 40 cm | Tailwind's own `text-sm` to `text-4xl` |
| Ring table | the scorekeeper's 1280 by 800 touchscreen | arm's length | `text-ring-*` |
| TV | the ring scoreboard, 1920 by 1080 or 1280 by 720 | 15 m | `text-tv-*` |

## Colour roles

Use the role, never a raw colour. Each token gives `bg-`, `text-` and `border-` classes.

| Role | Token | Value | Use |
| --- | --- | --- | --- |
| Background | `ink` | `#0a0c10` | the page |
| Panel | `panel` | `#161b24` | cards, bars, the side menu |
| Raised | `raised` | `#232b39` | buttons, the active menu item, skeletons |
| Border | `line` | `#46536a` | card and button edges |
| Strong border | `line-strong` | `#5b6880` | the edge of a field you type in |
| Text | `white` | `#ffffff` | everything people must read |
| Muted text | `soft` | `#c9d2df` | descriptions, hints |
| Faint text | `faint` | `#9aa6b8` | small labels only, never a sentence |
| Accent | `accent` (text on it: `on-accent`) | `#ffd60a` | the next thing to press, the focus ring, the active tab, a toggle that is on, and the states that want someone to act now (sudden death, a final call) |
| Success | `good` | `#3ddc84` | done, connected, passed |
| Warning | `warn` | `#ffa630` | needs a look soon: slow, waiting, offline |
| Danger | `danger` | `#ff6b6b` | cannot be undone, or rarely wanted: delete, penalty, not here |
| Info | `info` | `#5cb8ff` | a state to know about: medical hold, gear check, a division in progress, progress bars |
| First corner | `red` (text on it: `on-red`) | from the event's look | the first fighter |
| Second corner | `blue` (text on it: `on-blue`) | from the event's look | the second fighter |

- **At most one primary (accent) button in view.** Everything else is secondary. A status is never drawn in the accent: in progress is info, done is success, not started is neutral.
- **The state of a match has one colour on every screen**, from [`src/lib/match-state-tone.ts`](../src/lib/match-state-tone.ts): medical hold and gear check info, sudden death, overtime, time up, result to confirm and a final call accent, not connected warning.
- Each of accent, success, warning, danger and info has a `-soft` wash (`bg-good-soft`) for the inside of a chip or notice. The words on a wash stay white.
- The corner colours are never written into a page. `lookStyle` in [`src/lib/look.ts`](../src/lib/look.ts) sets them on the element that holds a match, with a text colour that reads on each. Draw a corner with `corner-red`, `btn-red` or `dot-red` (and the `blue` ones). "Red" and "blue" in code mean first and second corner, whatever the event calls them.
- Danger is not the first corner's red. On the ring table a danger button is an outline, never a filled block, so it can never be taken for a corner.
- Every text colour above reaches at least 4.5 to 1 on background, panel and raised (faint on raised is the lowest, 5.8 to 1).

## Type

The typeface is Inter, bundled in [`public/fonts`](../public/fonts) with its licence and loaded by `next/font/local` in [`src/app/layout.tsx`](../src/app/layout.tsx). No page asks the internet for a font. Inter's variable file switches to its display cut at large sizes by itself, which tightens the big scoreboard numbers.

**Every score, clock, count and number column uses tabular numbers**: the `digits` class, or a `<table>`, which has them already.

Desk and phone, Tailwind's own steps:

| Step | Class | Size | Use |
| --- | --- | --- | --- |
| Caption | `text-sm` | 14px | chips, hints, small labels |
| Body | `text-base` | 16px | everything else; never smaller for a sentence |
| Lead | `text-lg` | 18px | an empty state's title, the first line on a form page |
| Card title | `text-xl` | 20px | `Card` titles |
| Section | `text-2xl` | 24px | a group of cards |
| Page title | `text-3xl`, `sm:text-4xl` | 30 to 36px | `PageHeader` |
| Stat | `text-3xl`, `sm:text-4xl` | 30 to 36px | `StatTile` numbers |

Ring table (`text-ring-*`):

| Step | Size | Use |
| --- | --- | --- |
| `ring-label` | 18px | corner names, small status |
| `ring-body` | 20px | sentences, the last entry |
| `ring-action` | 24px | button words |
| `ring-title` | 28px | a step's question: "Ring-out: who stepped out?" |
| `ring-name` | 32px | a fighter's name |
| `ring-clock` | 72px | the match clock |
| `ring-score` | 112px | a score |

TV (`text-tv-*`), sized to the screen so 1080p and 720p show the same picture. Pixel sizes are at 1920 by 1080:

| Step | Size | Use |
| --- | --- | --- |
| `tv-caption` | about 29px | corner names, labels, the club after an on-deck name, the one "On deck" line when no pair is on deck |
| `tv-body` | about 40px | the last action, club names, notices, who is on deck under each corner |
| `tv-name` | about 67px | fighter names (up to two lines on the score panels) |
| `tv-title` | about 95px | "Get ready", "Gear check", a state's headline, a winner's name too long for `tv-hero` |
| `tv-clock` | about 162px | the clock |
| `tv-hero` | about 184px | the winner's name |
| `tv-score` | about 410px | a score: the digits stand about 300px tall at 1080p, readable from 15 m on a 50 inch TV |
| `tv-score-compact` | about 302px | a score while the sudden death band is showing |

A name is never shortened with an ellipsis on the scoreboard. Where a name is shown large (the winner, the pair getting ready), it takes the largest step at which no word is broken in the middle and it needs at most two lines (`fittingSize` in `BoardScreen.tsx`). A club may be shortened, and after an on-deck name it is left out when there is no room for a useful part of it.

Weights: 400 for sentences, 600 for labels and buttons, 700 for titles and names, 800 to 900 only for TV numbers and the winner.

Words are sentence case. The only uppercase is a short label set with `uppercase tracking-label` (the corner name on a panel, a group label in the menu).

## Spacing

Tailwind's 4px steps, from this short list only: 1 (4px), 1.5 (6px), 2 (8px), 3 (12px), 4 (16px), 5 (20px), 6 (24px), 8 (32px), 10 (40px), 12 (48px), 16 (64px).

- Inside a card: `p-4`, `sm:p-5`. Between cards: `gap-5`. Between a label and its field: `mb-1`. Between fields: `gap-5`.
- Page column: `max-w-7xl` (1280px), `px-4`, `lg:px-8`.
- On the TV, space is in screen units (`vw`, `vh`) so it scales with the picture.

## Radius

| Class | Size | Use |
| --- | --- | --- |
| `rounded-lg` | 8px | small things inside a card: menu items, skeletons |
| `rounded-xl` | 12px | buttons, fields, notices |
| `rounded-2xl` | 16px | cards, panels, the ring table's corner panels |
| `rounded-tv` | about 27px at 1080p | the TV's panels and bars |
| `rounded-full` | | chips, badges, dots |

## Shadows

| Class | Use |
| --- | --- |
| `shadow-card` | a card or panel sitting just above the page |
| `shadow-overlay` | something floating over the page: a menu, the phone's side drawer |
| `shadow-tab` | the accent line under the active tab |

Borders do most of the work. Never stack a shadow on a corner block.

## Buttons

| Look | Class | Use |
| --- | --- | --- |
| Primary | `btn-primary` | the one next thing to press on the screen |
| Secondary | `btn` | everything else, and both of two actions side by side |
| Quiet | `btn-quiet` | a way back or a small aside; the words are underlined so it never reads as a label |
| Danger | `btn-danger` | an outline, for what cannot be undone or is rarely wanted: remove, forfeit, go back a version |
| On | `btn-on` | a toggle that is switched on (`aria-pressed`): an accent edge and wash, never a filled accent block |
| Disabled | any, `disabled` | grey words on the panel with a dashed edge, never a dimmed colour, so it cannot be taken for a live button |

A fold (`Disclosure` in `ui/parts.tsx`, which **How this works** also uses) has a "+" at the right that turns into a cross when open. A guide is linked with `GuideLink`, in plain words, never by its file path. A time is typed in `TimeField`, on the 24-hour clock.

## Touch targets

- At least 48px everywhere (`.btn` is `min-h-12`).
- At least 56px on the ring table: the scorekeeper's frame carries `ring-ui`, which raises every button to `min-h-14`. Scoring buttons are far larger.

## Focus and motion

- Keyboard focus is a 3px accent outline, 2px clear of the element, on everything (`:focus-visible` in `globals.css`). Never remove it.
- Motion is short and plain: colour changes over 150ms, the winner view rises in over 0.6s, the last action bar fades out over 1.2s, skeletons glow slowly. Nothing slides or bounces.
- With "reduce motion" switched on in the system, every animation and transition stops, and skeletons stay still.
- TV pages change with a plain cut, never a fade from nothing, so a slow TV browser never sits dim.

## Icons

- One set: [Lucide](https://lucide.dev) (`lucide-react`, ISC licence), bundled. Ask for one through `Icon` in [`src/components/ui/icons.tsx`](../src/components/ui/icons.tsx) by its name there, so the set can change in one place. Add a name there before using a new icon.
- An icon sits beside words and never replaces them, so every icon is `aria-hidden`. A button with only an icon has an `aria-label`.
- Sizes: `h-4 w-4` in chips, `h-5 w-5` in menus and buttons, `h-6 w-6` and up on the ring table and the TV.
- Use them in the desk menu, on buttons where they help to find the button again (Sign out, Start clock, Undo), and in status chips (Connected, Offline, Medical hold).

## QR codes

A QR code (the poster for the live page, the fighter schedule) is drawn in the page by `QrCode` in [`src/components/ui/QrCode.tsx`](../src/components/ui/QrCode.tsx), with [uqr](https://github.com/unjs/uqr) (MIT licence, a port of Project Nayuki's generator), bundled: no QR code maker on the internet. Black on white with the standard's four-square white border, medium error correction.

## The mark

OpenRing has two pictures, kept as originals in [`branding/source`](../branding/source) (see [`branding/README.md`](../branding/README.md)). The icon is a navy shield with a gold "OR" and two crossed longswords: [`public/openring-icon.png`](../public/openring-icon.png). It is the browser tab icon, the phone home screen icon and the web app manifest's icon, and it sits in the desk header, the scorekeeper's header and the ring screen start-up. A scoreboard shows it where an event or division has no logo of its own (`LogoOrMark` in [`src/components/OpenRingMark.tsx`](../src/components/OpenRingMark.tsx)). The logo is the round badge with the name on a red ribbon: [`public/openring-logo-512.webp`](../public/openring-logo-512.webp), large and faint behind the whole of the front page, the first setup, the sign-in and the password reset ([`public/openring-logo-1024.webp`](../public/openring-logo-1024.webp), drawn by the page's own background: `BrandLine` with `big` marks the page, see `body:has([data-brand-backdrop])` in `src/app/globals.css`), behind the ring station's waiting page (`openring-logo.webp` beside it), and on the ring station's start-up screen. After changing an original, run `node scripts/make-icons.mjs` to remake every copy.

The name is written beside either picture from `APP_NAME` in [`src/lib/app.ts`](../src/lib/app.ts).

## States

Every screen that loads or lists something shows one of these, never a blank area:

- **Loading:** `Skeleton` or `LoadingState`, in the shape of what is coming.
- **Empty:** `EmptyState`: what is missing ("No matches yet") and what to do about it, with the button to do it.
- **Error:** `ErrorState`: what went wrong in plain words and what to do next ("Try again").
- **Offline or reconnecting:** a chip, quiet on a TV ("Reconnecting" in a corner), plainer on the ring table, where the person must know whether entries are waiting to be sent.

## Words

- Plain words for people who are not technical. Say what happens next.
- Sentence case everywhere: "Start clock", not "Start Clock".
- Never an em dash or an en dash. Use a colon, a comma or a full stop.
- Numbers as figures: "3 points", "Ring 2".
- Name a fighter by their name and a corner by its name from the look ("Gold"), never "red" or "blue" unless those are the names.
- Never a real club, event or person in the code. The try-it data uses invented names.

## Screenshots

[`docs/screenshots`](screenshots) shows the look at its target sizes: the scoreboard at 1920 by 1080 and 1280 by 720 in every state, the scorekeeper at 1280 by 800, and setup, sign-in and start-up at 375px wide. Sudden death, the board's "no more matches", "waiting for" and draw pictures, and "Reconnecting" were drawn by the real page from a changed copy of the server's answer, because the made-up tournament does not reach them by itself.
