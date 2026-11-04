import { cache } from "react";
import { createClient } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabaseKey, supabaseUrl } from "./supabase/config";
import { CONTENT_TAG, defaultContent, mergeContent, type SiteContent } from "./content";
import type { Product } from "./types";

/**
 * Public data for server components: website content, shop products and gallery photos.
 * Cached by Next.js (tag CONTENT_TAG) and refreshed as soon as the admin saves any of them
 * (lib/refresh-website.ts), or every 10 minutes at the latest.
 */
const publicClient = () =>
  createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false },
    global: {
      fetch: (input, init) => fetch(input, { ...init, next: { revalidate: 600, tags: [CONTENT_TAG] } }),
    },
  });

export const getContent = cache(async (): Promise<SiteContent> => {
  if (!isSupabaseConfigured) return defaultContent;
  // Before migration 006 the table doesn't exist; the error just means "use defaults".
  const { data } = await publicClient().from("site_content").select("data").eq("key", "home").maybeSingle();
  return mergeContent(data?.data);
});

/** Products shown in the shop, in shop order. */
export const getProducts = cache(async (): Promise<Product[]> => {
  if (!isSupabaseConfigured) return [];
  const { data } = await publicClient()
    .from("products")
    .select("*")
    .eq("is_active", true)
    .order("sort_order")
    .order("created_at", { ascending: false });
  return (data as Product[]) ?? [];
});

/** Gallery slideshow photos. Empty before migration 004 or when none are uploaded. */
export const getGallery = cache(async (): Promise<{ src: string; caption: string | null }[]> => {
  if (!isSupabaseConfigured) return [];
  const { data, error } = await publicClient()
    .from("gallery_photos")
    .select("image_url, caption")
    .eq("is_active", true)
    .order("sort_order")
    .order("id");
  return error || !data ? [] : data.map((d) => ({ src: d.image_url, caption: d.caption }));
});
