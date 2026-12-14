// A QR code drawn in the page itself, with no internet: black squares on
// white, for a poster or a printout. A phone's camera opens the address in
// it. Made by uqr (MIT licence, a port of Project Nayuki's QR code
// generator), with medium error correction so a crease or a smudge on the
// paper still reads, and the four-square white border the standard asks
// for.
import { encode } from "uqr";

export function QrCode({ text, className = "", label }: { text: string; className?: string; label?: string }) {
  const { data, size } = encode(text, { ecc: "M", border: 4 });
  let path = "";
  data.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) path += `M${x} ${y}h1v1h-1z`;
    }),
  );
  return (
    <svg
      className={className}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={label ?? `QR code for ${text}`}
      data-qr={text}
    >
      <rect width={size} height={size} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  );
}
