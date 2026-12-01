import type { Metadata, Viewport } from "next";
import { Anton, Inter, JetBrains_Mono } from "next/font/google";
import type { ReactNode } from "react";
import { AppProviders } from "@/providers/app-providers";
import "./globals.css";

/*
 * Fonts are downloaded at build time and served from our own domain
 * (next/font), so visitors' browsers never contact Google.
 * Anton is not a variable font, so its single weight is named explicitly.
 */
const anton = Anton({ subsets: ["latin"], weight: "400", variable: "--font-anton", display: "swap" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "ClearSample · Sample clearance tool",
    template: "%s · ClearSample",
  },
  description:
    "Find a sample, ask the people who own it, and keep every offer and decision on record.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
    { media: "(prefers-color-scheme: light)", color: "#ecebe6" },
  ],
};

/**
 * Root layout: the <html> shell shared by every page.
 * Page chrome (navbar, footer, sidebars) belongs to the route-group layouts,
 * because public pages and dashboards look different.
 *
 * `suppressHydrationWarning` is needed because next-themes sets the theme
 * class on <html> before React hydrates.
 *
 * `data-scroll-behavior="smooth"` tells Next.js that the smooth scrolling set
 * in globals.css is intentional, so it handles it correctly on navigation.
 */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${anton.variable} ${inter.variable} ${jetbrainsMono.variable} light`}
      data-theme="light"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased">
        {/* First focusable element on every page: lets keyboard users jump past the navigation. */}
        <a
          href="#main-content"
          className="sr-only caps focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-[100001] focus:border-2 focus:border-ink focus:bg-signal-yellow focus:px-4 focus:py-3 focus:text-on-signal"
        >
          Skip to main content
        </a>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
