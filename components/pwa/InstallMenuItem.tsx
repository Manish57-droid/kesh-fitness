"use client";
import { useState } from "react";
import { Download } from "lucide-react";
import { useInstall } from "@/lib/pwa";
import InstallSteps from "./InstallSteps";

/** "Install app" row for the mobile menu. Hidden once installed or where the browser can't install. */
export default function InstallMenuItem() {
  const { mode, install } = useInstall();
  const [steps, setSteps] = useState(false);
  if (mode === "none") return null;

  return (
    <li className="border-t border-brand-line py-3">
      <button
        onClick={() => (mode === "ios" ? setSteps(!steps) : install())}
        className="flex w-full items-center justify-between text-sm text-fg/80"
        aria-expanded={mode === "ios" ? steps : undefined}
      >
        <span>Install the app</span>
        <span className="btn-ghost btn-sm">
          <Download className="h-4 w-4" /> Install
        </span>
      </button>
      {steps && (
        <div className="mt-3">
          <InstallSteps />
        </div>
      )}
    </li>
  );
}
