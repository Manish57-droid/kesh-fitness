// Last-loaded receipt / diet plan / join status, kept on the phone so they open without internet.
// (Live data comes from Supabase POST requests, which the service worker can't save.)
import { KEYS, readJSON, writeJSON } from "./storage";

type Kind = "order" | "diet" | "join";
const INDEX = `${KEYS.offline}index`;
const MAX = 30;

const keyFor = (kind: Kind, token: string) => `${KEYS.offline}${kind}:${token}`;

export function readOffline<T>(kind: Kind, token: string): T | null {
  return readJSON<T | null>(keyFor(kind, token), null);
}

export function saveOffline(kind: Kind, token: string, data: unknown) {
  if (!data) return;
  const key = keyFor(kind, token);
  writeJSON(key, data);
  // Remember the newest few; forget the oldest so storage stays small.
  const index = [key, ...readJSON<string[]>(INDEX, []).filter((k) => k !== key)];
  for (const old of index.slice(MAX)) {
    try {
      localStorage.removeItem(old);
    } catch {}
  }
  writeJSON(INDEX, index.slice(0, MAX));
}
