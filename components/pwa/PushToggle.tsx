"use client";
import { useEffect, useState } from "react";
import { BellOff, BellRing, Loader2 } from "lucide-react";
import { pushState, turnOffPush, turnOnPush, type PushState } from "@/lib/push";

/** Footer of the bell dropdown: get announcements as phone notifications. */
export default function PushToggle() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    pushState().then(setState).catch(() => setState("unsupported"));
  }, []);

  if (!state || state === "unconfigured" || state === "unsupported") return null;

  const toggle = async () => {
    setBusy(true);
    setError("");
    try {
      if (state === "on") await turnOffPush();
      else {
        const err = await turnOnPush();
        if (err) setError(err);
      }
      setState(await pushState());
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border-t border-brand-line px-4 py-3 text-sm">
      {state === "ios-install" ? (
        <p className="flex items-start gap-2 text-fg/70">
          <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-brand-red" />
          <span>To get alerts on iPhone, add this site to your Home Screen (Share → Add to Home Screen) and open it from there.</span>
        </p>
      ) : state === "denied" ? (
        <p className="flex items-start gap-2 text-fg/70">
          <BellOff className="mt-0.5 h-4 w-4 shrink-0 text-brand-muted" />
          <span>Alerts are blocked. Allow notifications for this site in your browser settings to turn them on.</span>
        </p>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <span className="text-fg/80">{state === "on" ? "Phone alerts are on" : "Get alerts on this phone"}</span>
          <button onClick={toggle} disabled={busy} className={`${state === "on" ? "btn-ghost" : "btn-primary"} btn-sm shrink-0`}>
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : state === "on" ? (
              <BellOff className="h-4 w-4" />
            ) : (
              <BellRing className="h-4 w-4" />
            )}
            {state === "on" ? "Turn off" : "Turn on"}
          </button>
        </div>
      )}
      {error && <p className="mt-2 text-xs text-brand-red">{error}</p>}
    </div>
  );
}
