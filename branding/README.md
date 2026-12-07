# OpenRing's icon and logo

The originals, as supplied by the project's owner, are in `source/`. Like the rest of OpenRing, the originals and every copy made from them are under the MIT licence (see [LICENSE](../LICENSE)): anyone may use them, change them or make their own. Every other copy is made from them by one script, so it can be made again after a change:

```
node scripts/make-icons.mjs
node scripts/make-icons.mjs --preview SOME-FOLDER   (also larger copies on light, dark and magenta grounds, to look at)
```

It uses sharp, which comes with Next.js (`npm ci` first). The copies are committed, so a build never needs to run it.

## The originals

| File | What it is |
|---|---|
| `source/openring-icon-shield.webp` | The **icon**: a navy shield with a gold "OR" and two crossed longswords, 2000 by 2000, already on a transparent ground. |
| `source/openring-logo-badge.jpg` | The **logo**: a round badge with laurels, crossed longswords, a fencing mask, a shield and "OpenRing" on a red ribbon, 2000 by 2000, on a near-black square. |

## What is made from them

From the icon. The original's ground is already transparent; the script clears a few nearly invisible stray pixels at its edges (alpha 1 to 3), trims it to the drawing and makes it square with 2% empty border.

| File | Size | Used for |
|---|---|---|
| `public/openring-icon.png` | 512, transparent | The icon in the app's pages (`OpenRingMark` in `src/components/OpenRingMark.tsx`): desk header, scorekeeper's top bar, ring screen start-up, scoreboards with no event logo. |
| `public/icon-192.png`, `public/icon-512.png` | 192 and 512, transparent | The web app manifest (`src/app/manifest.ts`); 192 is also the page icon in `src/app/layout.tsx`. |
| `public/icon-maskable-512.png` | 512, opaque | The manifest's "maskable" icon, for phones that cut icons to their own shape: the icon at 72% in the middle of the app's dark background (`#0a0c10`), inside the safe zone. |
| `public/apple-touch-icon.png` | 180, opaque | The iPhone and iPad home screen icon: the icon at 86% on `#0a0c10`. |
| `src/app/favicon.ico` | 16, 32 and 48 | The browser tab icon. The 16 pixel picture is the shield alone, as the swords are a blur at that size. |
| `installer/pi/stage-openring/00-kiosk/files/openring-icon.png` | 160, transparent | The ring station's waiting page and station settings screen. |

From the logo. The near-black ground is cut out by a flood fill from the picture's edges over pixels close to the ground's colour (measured from the top rows), so nothing dark inside the badge is touched. Pixels part way between the ground and the drawing get part transparency, with the ground's colour taken out of them, so the edge stays smooth with no dark fringe on a light page. Then it is trimmed and made square with 1% empty border.

| File | Size | Used for |
|---|---|---|
| `public/openring-logo-512.webp` | 512, transparent | The logo in the app's pages (`OpenRingLogo`, and `BrandLine` with `big`): front page, first setup, organiser sign-in, password reset. Also the top of the README. |
| `public/openring-logo-1024.webp` | 1024, transparent | A larger copy, for anywhere a bigger logo is wanted. |
| `installer/pi/stage-openring/00-kiosk/files/plymouth-openring/openring-logo.png` | 640, transparent (full colour, no colour table) | The ring station's start-up screen (Plymouth, see `installer/README.md`). |

The PNG files, apart from the start-up screen's, are reduced to 256 colours with transparency, which these drawings keep with no visible change at the sizes they are shown. The logo is WebP, which keeps its shading at a fraction of a PNG's size.
