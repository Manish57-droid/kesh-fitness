import type { Metadata } from "next";
import AdminHeader from "@/components/admin/AdminHeader";
import DietAdminView from "@/components/admin/DietAdminView";
import { requireAdmin } from "@/lib/auth";
import type { DietRequest, DietTemplate } from "@/lib/types";

export const metadata: Metadata = { title: "Diet Plans – Kesh Fitness Admin" };

export default async function DietAdminPage() {
  const { supabase } = await requireAdmin();
  const [requests, templates] = await Promise.all([
    supabase.from("diet_requests").select("*, order:orders(*)").order("created_at", { ascending: false }).limit(500),
    supabase.from("diet_templates").select("*").order("min_kg"),
  ]);
  const missing = ["42P01", "PGRST205"].includes(requests.error?.code ?? "");
  return (
    <>
      <AdminHeader title="Diet Plans" subtitle="Weight gain plans bought on the website. Confirm the payment, then check or edit each plan." />
      {missing ? (
        <div className="card p-8 text-center">
          <p className="font-display text-2xl tracking-wide">Diet plans not set up yet</p>
          <p className="mt-2 text-sm text-fg/70">
            Run <code className="text-brand-red">supabase/migrations/014_weight_gain_diet.sql</code> in the Supabase SQL Editor, then refresh.
          </p>
        </div>
      ) : (
        <DietAdminView initial={(requests.data as DietRequest[]) ?? []} templates={(templates.data as DietTemplate[]) ?? []} />
      )}
    </>
  );
}
