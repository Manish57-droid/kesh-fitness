import type { Metadata } from "next";
import { WifiOff } from "lucide-react";
import DumbbellArt from "@/components/DumbbellArt";
import RetryButton from "./RetryButton";

export const metadata: Metadata = { title: "You're offline", robots: { index: false } };

/** Shown by the service worker when there's no internet and the page wasn't saved before. */
export default function Offline() {
  return (
    <main className="flex min-h-[100svh] flex-col items-center justify-center px-4 pb-16 text-center">
      <DumbbellArt className="w-56 text-brand-red/30" />
      <WifiOff className="mt-6 h-10 w-10 text-brand-red" />
      <h1 className="mt-3 font-display text-4xl tracking-wide">You&apos;re offline</h1>
      <p className="mt-2 max-w-sm text-sm text-fg/70">
        This page needs the internet. Pages you opened before, your receipts and diet plans still work.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <RetryButton />
        <a href="/" className="btn-ghost">
          Home
        </a>
      </div>
    </main>
  );
}
