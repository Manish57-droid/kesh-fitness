"use client";
import { PlusSquare, Share } from "lucide-react";

/** iPhone/iPad Safari has no install button; these are the steps. */
export default function InstallSteps() {
  return (
    <ol className="space-y-2 text-sm text-fg/80">
      <li className="flex items-center gap-2">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-red text-xs font-bold text-white">1</span>
        <span>
          Tap <Share className="inline h-4 w-4 align-text-bottom text-brand-red" aria-label="Share" /> <b>Share</b> in Safari&apos;s
          toolbar
        </span>
      </li>
      <li className="flex items-center gap-2">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-red text-xs font-bold text-white">2</span>
        <span>
          Choose <PlusSquare className="inline h-4 w-4 align-text-bottom text-brand-red" aria-hidden /> <b>Add to Home Screen</b>
        </span>
      </li>
      <li className="flex items-center gap-2">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-red text-xs font-bold text-white">3</span>
        <span>
          Tap <b>Add</b>, then open Kesh Fitness from your home screen
        </span>
      </li>
    </ol>
  );
}
