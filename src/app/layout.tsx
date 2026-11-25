import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { APP_NAME } from "@/lib/app";
import "./globals.css";

// Inter, bundled with the app (public/fonts, under the SIL Open Font
// Licence in public/fonts/LICENSE-Inter.txt). One variable file holds every
// weight and the display cut for large numbers. It is served by this server,
// so nothing is fetched from the internet.
const inter = localFont({
  src: "../../public/fonts/InterVariable.woff2",
  variable: "--font-inter",
  weight: "100 900",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: APP_NAME, template: `%s | ${APP_NAME}` },
  description: "Tournament scoring for historical fencing.",
  // The OpenRing mark (public/openring-mark.svg). favicon.ico beside this
  // file and the PNG icons are made from it by scripts/make-icons.mjs.
  icons: {
    icon: [{ url: "/openring-mark.svg", type: "image/svg+xml" }],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0a0c10",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`h-full antialiased ${inter.variable}`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
