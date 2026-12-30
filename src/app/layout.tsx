import NativeWalkthrough from "./NativeWalkthrough";
import type { Metadata } from "next";
import { SITE_URL, SITE_TITLE, SITE_DESCRIPTION } from "@/lib/site";
import { Inter, JetBrains_Mono, Noto_Sans_Arabic, Instrument_Serif } from "next/font/google";
import { Suspense } from "react";
import { LiveTour } from "@/components/admin/live-tour";
import { FeedbackWidgetLoader } from "@/components/feedback-widget/FeedbackWidgetLoader";
import { Toaster } from "sonner";
import { BrandProvider } from "@/lib/brand";
import { BrandScopeForRoute } from "@/components/brand/brand-scope-for-route";
import { HqThemeScript } from "@/components/hq-path/hq-path";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  axes: ["opsz"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  variable: "--font-display",
  weight: "400",
  style: ["normal", "italic"],
  display: "swap",
});

const notoSansArabic = Noto_Sans_Arabic({
  subsets: ["arabic"],
  variable: "--font-arabic",
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: SITE_TITLE,
    template: "%s — Openstage",
  },
  description: SITE_DESCRIPTION,
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/favicon.ico",
    apple: "/apple-touch-icon.png",
  },
  openGraph: {
    type: "website",
    siteName: "Openstage",
    locale: "en_US",
    images: [
      {
        url: "/api/og",
        width: 1200,
        height: 630,
        alt: "Openstage",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    images: ["/api/og"],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Human Quest day/night, set before first paint (only the home page uses it). */}
        <HqThemeScript />
      </head>
      <body className={`${inter.variable} ${jetbrainsMono.variable} ${instrumentSerif.variable} ${notoSansArabic.variable} antialiased`}>
        <BrandProvider>
          <Suspense>
            <BrandScopeForRoute>{children}</BrandScopeForRoute>
          </Suspense>
          <FeedbackWidgetLoader />
          <Toaster position="bottom-left" richColors />
          <LiveTour />
        </BrandProvider>
        <NativeWalkthrough />
      </body>
    </html>
  );
}
