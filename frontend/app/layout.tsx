import type { Metadata, Viewport } from "next";
import { DM_Sans, Noto_Sans_Devanagari, Noto_Sans_Tamil, Playfair_Display } from "next/font/google";
import "./globals.css";
import { ToastProvider } from "@/components/ToastProvider";
import { LanguageProvider } from "@/components/i18n-provider";

// The landing page's two families: Playfair Display for headings, DM Sans for body.
const playfair = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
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
    { media: "(prefers-color-scheme: light)", color: "#0f1a14" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1a14" },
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
        className={`${dmSans.variable} ${playfair.variable} ${notoDevanagari.variable} ${notoTamil.variable} font-sans antialiased`}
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
