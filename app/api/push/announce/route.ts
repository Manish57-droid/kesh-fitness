import { NextResponse } from "next/server";
import webpush from "web-push";
import { createClient } from "@/lib/supabase/server";

// web-push needs Node's crypto, not the edge runtime.
export const runtime = "nodejs";

type Sub = { id: number; endpoint: string; p256dh: string; auth: string };

/**
 * Admin → Announcements: sends announcement `id` as a push notification to every phone that
 * turned alerts on (migration 015). Phones that are gone (410/404) are removed.
 */
export async function POST(request: Request) {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) {
    return NextResponse.json({ error: "Push notifications aren't set up on the server (VAPID keys missing)." }, { status: 503 });
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") return NextResponse.json({ error: "Admins only" }, { status: 403 });

  const { id } = (await request.json().catch(() => ({}))) as { id?: number };
  const { data: note } = await supabase.from("notifications").select("id, title, body").eq("id", id ?? -1).single();
  if (!note) return NextResponse.json({ error: "Announcement not found" }, { status: 404 });

  const { data: subs, error } = await supabase.from("push_subscriptions").select("id, endpoint, p256dh, auth");
  if (error) {
    const missing = error.code === "42P01" || error.code === "PGRST205";
    return NextResponse.json(
      { error: missing ? "Run supabase/migrations/015_push_notifications.sql in the SQL Editor first." : error.message },
      { status: missing ? 503 : 500 }
    );
  }

  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:admin@example.com", publicKey, privateKey);
  const payload = JSON.stringify({ title: note.title, body: note.body ?? "", url: "/", tag: `announcement-${note.id}` });

  const gone: number[] = [];
  let sent = 0;
  // A few at a time so a big list doesn't open hundreds of connections at once.
  const list = (subs as Sub[]) ?? [];
  for (let i = 0; i < list.length; i += 20) {
    await Promise.all(
      list.slice(i, i + 20).map(async (s) => {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
            TTL: 60 * 60 * 24, // deliver within a day if the phone is offline
          });
          sent++;
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) gone.push(s.id);
        }
      })
    );
  }
  if (gone.length) await supabase.from("push_subscriptions").delete().in("id", gone);

  return NextResponse.json({ sent, removed: gone.length, total: list.length });
}
