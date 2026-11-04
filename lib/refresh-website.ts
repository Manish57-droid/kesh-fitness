/**
 * After the admin changes something visitors see (content, products, gallery), rebuild the
 * cached public pages so the change shows right away. Never throws.
 */
export async function refreshWebsite() {
  await fetch("/api/revalidate", { method: "POST" }).catch(() => {});
}

/** Uploaded files get a new random name each time, so browsers can keep them for a year. */
export const IMMUTABLE = "31536000";
