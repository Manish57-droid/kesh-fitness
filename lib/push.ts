// Browser side of push notifications (migration 015, public/sw.js).
import { createClient } from "./supabase/client";
import { isIos, isStandalone } from "./pwa";

export const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

export type PushState =
  | "unconfigured" // no VAPID key set for this site
  | "unsupported" // browser can't do push
  | "ios-install" // iPhone/iPad: push only works in the installed app
  | "denied" // the visitor blocked notifications
  | "off"
  | "on";

function keyBytes(base64: string) {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function registration() {
  return navigator.serviceWorker?.getRegistration();
}

export async function pushState(): Promise<PushState> {
  if (!vapidPublicKey) return "unconfigured";
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!supported) return isIos() && !isStandalone() ? "ios-install" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  const reg = await registration();
  const sub = await reg?.pushManager.getSubscription();
  return sub ? "on" : "off";
}

const save = (sub: PushSubscription) => {
  const json = sub.toJSON();
  return createClient().rpc("save_push_subscription", {
    p_endpoint: sub.endpoint,
    p_p256dh: json.keys?.p256dh ?? "",
    p_auth: json.keys?.auth ?? "",
    p_user_agent: navigator.userAgent,
  });
};

/** Asks permission and saves this phone. Returns an error message, or "" on success. */
export async function turnOnPush(): Promise<string> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return "Alerts were not allowed. You can allow them later in your browser settings.";
  const reg = (await registration()) ?? (await navigator.serviceWorker.ready);
  if (!reg) return "Please reload the page and try again.";
  try {
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidPublicKey) }));
    const { error } = await save(sub);
    if (error) return error.code === "PGRST202" ? "Alerts aren't set up yet. Please try again later." : error.message;
    return "";
  } catch (e) {
    return (e as Error).message || "Couldn't turn on alerts.";
  }
}

export async function turnOffPush() {
  const sub = await (await registration())?.pushManager.getSubscription();
  if (!sub) return;
  await createClient().rpc("remove_push_subscription", { p_endpoint: sub.endpoint });
  await sub.unsubscribe();
}

/** Keeps a phone that already has alerts on saved (e.g. after the browser renews its subscription). */
export async function refreshPush() {
  if (!vapidPublicKey || !("serviceWorker" in navigator) || !("PushManager" in window)) return;
  const sub = await (await registration())?.pushManager.getSubscription();
  if (sub) await save(sub);
}
