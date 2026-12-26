/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    // Keep visited admin pages in the browser for 3 minutes so going back to one is instant.
    // A kept copy is refreshed in the background (components/admin/RefreshIfStale.tsx).
    staleTimes: { dynamic: 180, static: 300 },
  },
  async headers() {
    return [
      {
        // Built-in photos in public/images. Browsers reuse them for a day, then quietly re-check
        // for a week, so a replaced file shows up within a day.
        source: "/images/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
      {
        // The installed app's service worker: always re-checked, so app updates reach phones quickly.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};
module.exports = nextConfig;
