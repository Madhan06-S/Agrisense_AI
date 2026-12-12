import type { Metadata, Viewport } from "next";
import {
  JetBrains_Mono,
  Newsreader,
  Noto_Sans_Devanagari,
  Noto_Sans_Tamil,
  Plus_Jakarta_Sans,
} from "next/font/google";
import "./globals.css";
import { ToastProvider } from "@/components/ToastProvider";
import { LanguageProvider } from "@/components/i18n-provider";

// Editorial serif for meadow hero/display, geometric-humanist sans for UI, true mono for telemetry.
const newsreader = Newsreader({
  variable: "--font-serif-display",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

const notoDevanagari = Noto_Sans_Devanagari({
  variable: "--font-noto-devanagari",
  subsets: ["devanagari"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const notoTamil = Noto_Sans_Tamil({
  variable: "--font-noto-tamil",
  subsets: ["tamil"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "AgriSense AI: Satellite-Verified Crop Insurance",
  description:
    "Crop insurance claims assessed from Sentinel-2 vegetation data, rainfall records, and GPS-stamped field photos, with parametric payouts for severe loss.",
  keywords: ["agrisense", "parametric crop insurance", "satellite", "NDVI", "farmer", "PMFBY"],
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    shortcut: "/icon.svg",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#0c1711" },
    { media: "(prefers-color-scheme: dark)", color: "#0c1711" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${plusJakarta.variable} ${newsreader.variable} ${jetbrainsMono.variable} ${notoDevanagari.variable} ${notoTamil.variable} font-sans antialiased`}
      >
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[100] focus:rounded-md focus:border focus:border-primary focus:bg-surface focus:px-3 focus:py-2 focus:text-sm focus:text-text"
        >
          Skip to main content
        </a>
        <LanguageProvider>
          <ToastProvider>
            <div id="main-content">{children}</div>
          </ToastProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
