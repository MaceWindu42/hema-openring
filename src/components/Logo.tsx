// An event's or a division's logo. It is always served by this app's own
// server (see src/app/api/logos), so it shows with no internet. The name it
// belongs to is always written beside it, so the picture itself is left out
// of what a screen reader reads.
export function Logo({ src, className = "" }: { src: string; className?: string }) {
  return (
    // A plain picture: the app's image optimiser would fetch and resize it,
    // which a logo of a few kilobytes does not need.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" className={`shrink-0 object-contain ${className}`} draggable={false} />
  );
}
