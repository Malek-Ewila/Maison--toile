import type { Metadata, Viewport } from "next";
import { DM_Sans, Fraunces, Newsreader, Pinyon_Script } from "next/font/google";
import "./globals.css";

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
});

const newsreader = Newsreader({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-newsreader",
  display: "swap",
});

const pinyonScript = Pinyon_Script({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-pinyon-script",
  display: "swap",
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-dm-sans",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  title: {
    default: "Maison Étoile — A quiet corner of Cairo",
    template: "%s · Maison Étoile",
  },
  description:
    "Maison Étoile is a fictional boutique hotel in Garden City, Cairo: eighteen rooms and suites, one courtyard garden and an unhurried way of staying.",
  applicationName: "Maison Étoile",
};

export const viewport: Viewport = {
  themeColor: "#F3EBDD",
  colorScheme: "light",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${fraunces.variable} ${newsreader.variable} ${pinyonScript.variable} ${dmSans.variable}`}
    >
      <body className="bg-paper font-serif text-ink antialiased">{children}</body>
    </html>
  );
}
