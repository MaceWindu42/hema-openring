// The OpenRing mark: a ring with two crossed blades. The picture is
// public/openring-mark.svg, served by this app's own server. Screens show it
// where an event or a division has no logo of its own. The name is always
// written beside it, so the picture is left out of what a screen reader reads.
export function OpenRingMark({ className = "h-10 w-10" }: { className?: string }) {
  return (
    // A plain picture: the image optimiser has nothing to do for an SVG.
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/openring-mark.svg" alt="" className={`shrink-0 ${className}`} draggable={false} />
  );
}

// The logo for a screen: the event's or division's own, or the mark.
export function LogoOrMark({ src, className }: { src: string | null | undefined; className: string }) {
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt="" className={`shrink-0 object-contain ${className}`} draggable={false} />
    );
  }
  return <OpenRingMark className={`aspect-square ${className}`} />;
}

// The mark and the app's name, at the top of the setup, sign-in and start
// pages.
export function BrandLine({ name }: { name: string }) {
  return (
    <div className="flex items-center gap-3">
      <OpenRingMark className="h-12 w-12" />
      <p className="text-lg font-semibold text-soft">{name}</p>
    </div>
  );
}
