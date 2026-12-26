import type { Metadata, Viewport } from "next";
import { Bebas_Neue, Inter } from "next/font/google";
import "./globals.css";
import AuthProvider from "@/components/auth/AuthProvider";
import Pwa from "@/components/pwa/Pwa";
import { description, openGraph, title } from "@/lib/seo";
import { siteUrl } from "@/lib/site-url";
import { supabaseUrl } from "@/lib/supabase/config";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title,
  description,
  // Link preview on WhatsApp, Instagram, Facebook etc. The home page swaps in the current top-banner photo.
  openGraph,
  twitter: { card: "summary_large_image" },
  // Installed app (Add to Home Screen). The manifest is app/manifest.ts.
  applicationName: "Kesh Fitness",
  appleWebApp: { capable: true, title: "Kesh Fitness", statusBarStyle: "black" },
  formatDetection: { telephone: false },
};

// viewportFit "cover" lets the installed app use the whole screen; safe-area padding keeps content clear of the notch.
export const viewport: Viewport = { themeColor: "#0A0A0B", viewportFit: "cover" };

// Served from this site (no extra trip to Google) and preloaded, so text shows sooner.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const bebas = Bebas_Neue({ subsets: ["latin"], weight: "400", variable: "--font-bebas", display: "swap" });

// Applies the saved theme before first paint to avoid a flash. Dark is the default.
const themeScript = `try{if(localStorage.getItem("theme")==="light")document.documentElement.classList.remove("dark")}catch(e){}`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`dark ${inter.variable} ${bebas.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {/* Uploaded photos and live data come from Supabase; connect early so they load sooner. */}
        {/* Two links: images and data requests use separate connections. */}
        {supabaseUrl && <link rel="preconnect" href={supabaseUrl} />}
        {supabaseUrl && <link rel="preconnect" href={supabaseUrl} crossOrigin="anonymous" />}
      </head>
      <body>
        <AuthProvider>{children}</AuthProvider>
        <Pwa />
      </body>
    </html>
  );
}
