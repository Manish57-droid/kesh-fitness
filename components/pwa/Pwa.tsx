"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Download, X } from "lucide-react";
import { useInstall } from "@/lib/pwa";
import { refreshPush } from "@/lib/push";
import { KEYS, readJSON, writeJSON } from "@/lib/storage";
import InstallSteps from "./InstallSteps";

const SNOOZE_DAYS = 14;

/** Registers the service worker and offers "Install app" on phones (once, until dismissed). */
export default function Pwa() {
  const pathname = usePathname();
  const { mode, install } = useInstall();
  const [show, setShow] = useState(false);
  const [iosSteps, setIosSteps] = useState(false);

  useEffect(() => {
    // Only the live site gets a service worker, so development always shows fresh code.
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then(() => refreshPush())
      .catch(() => {});
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === "push-refresh") refreshPush();
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    if (mode === "none") return setShow(false);
    const closedAt = readJSON<number>(KEYS.installDismissed, 0);
    if (Date.now() - closedAt < SNOOZE_DAYS * 864e5) return;
    // Phones only, and not straight away.
    if (!window.matchMedia("(max-width: 1023px)").matches) return;
    const t = setTimeout(() => setShow(true), 8000);
    return () => clearTimeout(t);
  }, [mode]);

  const dismiss = () => {
    setShow(false);
    writeJSON(KEYS.installDismissed, Date.now());
  };

  if (!show || mode === "none" || pathname.startsWith("/admin")) return null;

  return (
    <div
      role="dialog"
      aria-label="Install the Kesh Fitness app"
      className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-[70] lg:bottom-4 mx-auto max-w-md animate-fade-up border border-brand-line bg-brand-card p-4 shadow-2xl print:hidden"
    >
      <div className="flex items-start gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/icon-192.png" alt="" className="h-11 w-11 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Get the Kesh Fitness app</p>
          <p className="mt-0.5 text-sm text-fg/70">Opens from your home screen, works offline and gets gym announcements.</p>
        </div>
        <button onClick={dismiss} aria-label="Not now" className="-m-1 p-1 text-brand-muted hover:text-fg">
          <X className="h-5 w-5" />
        </button>
      </div>

      {iosSteps ? (
        <div className="mt-4 border-t border-brand-line pt-4">
          <InstallSteps />
        </div>
      ) : (
        <div className="mt-4 flex gap-2">
          <button
            onClick={async () => {
              if (mode === "ios") return setIosSteps(true);
              if (await install()) setShow(false);
            }}
            className="btn-primary btn-sm flex-1"
          >
            <Download className="h-4 w-4" /> Install app
          </button>
          <button onClick={dismiss} className="btn-ghost btn-sm">
            Not now
          </button>
        </div>
      )}
    </div>
  );
}
