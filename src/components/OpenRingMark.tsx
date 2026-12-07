// The OpenRing pictures, made from branding/source by scripts/make-icons.mjs
// and served by this app's own server:
//  - the icon (public/openring-icon.png): the shield with "OR" and two
//    crossed longswords. Screens show it where there is little room, and
//    where an event or a division has no logo of its own.
//  - the logo (public/openring-logo-1024.webp): the round badge with the
//    name, faint and large behind the front page, the first setup, the
//    sign-in and the password reset (BrandBackdrop).
// The name is always written beside them, so the pictures are left out of
// what a screen reader reads.
export function OpenRingMark({ className = "h-10 w-10" }: { className?: string }) {
  return (
    // A plain picture, the same file at every size: the image optimiser
    // would only make more copies of a small PNG.
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/openring-icon.png" alt="" width={512} height={512} className={`shrink-0 object-contain ${className}`} draggable={false} />
  );
}

// The logo for a screen: the event's or division's own, or the icon.
export function LogoOrMark({ src, className }: { src: string | null | undefined; className: string }) {
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt="" className={`shrink-0 object-contain ${className}`} draggable={false} />
    );
  }
  return <OpenRingMark className={`aspect-square ${className}`} />;
}

// The badge, large and faint, behind a whole page: this empty mark tells
// the page's background to draw it (body:has([data-brand-backdrop]) in
// src/app/globals.css), so it sits under everything and takes no room.
export function BrandBackdrop() {
  return <span hidden data-brand-backdrop />;
}

// The app's name at the top of the setup, sign-in and start pages, beside
// the icon. With "big" (the front page, first setup, sign-in and password
// reset), the badge is also shown faint behind the whole page; not on the
// ring screen start-up, whose keypad needs every bit of contrast.
export function BrandLine({ name, big = false }: { name: string; big?: boolean }) {
  return (
    <>
      {big && <BrandBackdrop />}
      <div className="flex items-center gap-3">
        <OpenRingMark className="h-12 w-12" />
        <p className="text-lg font-semibold text-soft">{name}</p>
      </div>
    </>
  );
}
