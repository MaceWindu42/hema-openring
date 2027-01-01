// Line drawings for the ring walkthrough, drawn in the page so they work
// with no internet. Lines take the text colour.
import type { ReactNode } from "react";

function Drawing({ label, children }: { label: string; children: ReactNode }) {
  return (
    <svg viewBox="0 0 320 150" role="img" aria-label={label} className="h-auto w-full max-w-md text-soft" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

function Words({ x, y, children }: { x: number; y: number; children: string }) {
  return (
    <text x={x} y={y} textAnchor="middle" fill="currentColor" stroke="none" fontSize="14">
      {children}
    </text>
  );
}

// A screen on a foot: a TV.
function Tv({ x }: { x: number }) {
  return (
    <>
      <rect x={x} y="30" width="90" height="58" rx="4" />
      <path d={`M${x + 45} 88v12M${x + 25} 100h40`} />
      <Words x={x + 45} y={132}>TV</Words>
    </>
  );
}

// Two prongs and a lead: mains power.
function Plug({ x, y }: { x: number; y: number }) {
  return <path d={`M${x} ${y}h14v12h-14zM${x + 4} ${y}v-7M${x + 10} ${y}v-7`} />;
}

export function ServerDrawing() {
  return (
    <Drawing label="The server is joined to the Wi-Fi box by a cable. The ring screen talks to the Wi-Fi box with no cable.">
      <rect x="20" y="45" width="70" height="55" rx="6" />
      <circle cx="34" cy="60" r="3" />
      <path d="M34 86h42" />
      <Words x={55} y={132}>Server</Words>
      <path d="M90 78h40" />
      <rect x="130" y="64" width="60" height="30" rx="6" />
      <path d="M140 64l-6-24M180 64l6-24" />
      <Words x={160} y={132}>Wi-Fi box</Words>
      <path d="M204 60q10 16 0 34M218 50q18 26 0 54" />
      <rect x="244" y="50" width="56" height="42" rx="5" />
      <Words x={272} y={132}>Ring screen</Words>
    </Drawing>
  );
}

export function StationDrawing() {
  return (
    <Drawing label="The ring station's touchscreen has a cable to the TV and a lead to mains power.">
      <path d="M25 96l14-56h84l-14 56z" />
      <path d="M45 102h56" />
      <Words x={72} y={132}>Touchscreen</Words>
      <path d="M116 62h92" />
      <Words x={162} y={54}>HDMI</Words>
      <path d="M109 92h31v14" />
      <Plug x={133} y={113} />
      <Words x={178} y={124}>Power</Words>
      <Tv x={208} />
    </Drawing>
  );
}

export function LaptopDrawing() {
  return (
    <Drawing label="The laptop has a cable to the TV.">
      <rect x="35" y="38" width="80" height="52" rx="4" />
      <path d="M20 100h110l-15-10H35z" />
      <Words x={75} y={132}>Laptop</Words>
      <path d="M115 64h93" />
      <Words x={162} y={56}>HDMI</Words>
      <Tv x={208} />
    </Drawing>
  );
}

export function TabletDrawing() {
  return (
    <Drawing label="A tablet on its charger, joined to the Wi-Fi with no cable.">
      <rect x="95" y="22" width="80" height="90" rx="8" />
      <circle cx="135" cy="103" r="2" />
      <Words x={135} y={138}>Tablet or phone</Words>
      <path d="M175 70h50v20" />
      <Plug x={218} y={97} />
      <path d="M58 50q-10 16 0 34M44 40q-18 26 0 54" />
    </Drawing>
  );
}
