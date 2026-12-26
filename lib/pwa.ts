"use client";
// Install-as-app support shared by the banner and the menu item.
import { useEffect, useState } from "react";

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

if (typeof window !== "undefined") {
  // Chrome/Edge/Samsung fire this when the site can be installed; keep it for our own button.
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    notify();
  });
}

export const isIos = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

export type InstallMode = "none" | "prompt" | "ios";

/** "prompt": we can show the browser's install dialog. "ios": show Share → Add to Home Screen steps. */
export function useInstall() {
  const [mode, setMode] = useState<InstallMode>("none");

  useEffect(() => {
    const update = () => {
      if (isStandalone()) setMode("none");
      else if (deferred) setMode("prompt");
      else if (isIos()) setMode("ios");
      else setMode("none");
    };
    update();
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);

  /** Opens the install dialog. Returns true when the visitor installed. */
  const install = async () => {
    if (!deferred) return false;
    const e = deferred;
    deferred = null;
    await e.prompt();
    const { outcome } = await e.userChoice;
    notify();
    return outcome === "accepted";
  };

  return { mode, install };
}
