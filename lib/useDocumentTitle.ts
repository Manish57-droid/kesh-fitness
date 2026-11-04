import { useEffect } from "react";

/**
 * Sets the browser tab title once `title` is known. "Print / Save PDF" names the file after it,
 * so each receipt saves with its own receipt number instead of the same name every time.
 */
export function useDocumentTitle(title: string | null) {
  useEffect(() => {
    if (!title) return;
    const before = document.title;
    document.title = title;
    return () => {
      document.title = before;
    };
  }, [title]);
}
