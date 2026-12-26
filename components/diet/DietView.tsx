"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronRight, Clock, Loader2, Mail, MessageCircle, Phone, Printer, Sparkles, XCircle } from "lucide-react";
import PaymentPanel from "../shop/PaymentPanel";
import DietPlanText from "./DietPlanText";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { KEYS, readJSON, writeJSON } from "@/lib/storage";
import { formatIST } from "@/lib/format";
import { rupees } from "@/lib/site";
import type { GymDetails, SiteContent } from "@/lib/content";
import type { PublicDiet } from "@/lib/types";
import { readOffline, saveOffline } from "@/lib/offline";

const POLL_MS = 15_000;
const RETRY_MS = 5_000;

type Props = { token: string; gym: GymDetails; diet: SiteContent["diet"] };

/** Visitor's diet plan page: pay → wait for confirmation → see the plan, buy a custom one. */
export default function DietView({ token, gym, diet }: Props) {
  const router = useRouter();
  const [d, setD] = useState<PublicDiet | null | undefined>(undefined);
  const loaded = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!isSupabaseConfigured) return setD(null);
    const { data, error } = await createClient().rpc("get_diet", { p_token: token }).maybeSingle<PublicDiet>();
    // Keep what's on screen if a check fails (patchy mobile data). 22P02 = malformed link.
    if (error && error.code !== "22P02") {
      if (!loaded.current) {
        // Offline: show the copy saved last time while we keep retrying.
        setD((prev) => prev ?? readOffline<PublicDiet>("diet", token) ?? undefined);
        setTimeout(() => setAttempt((n) => n + 1), RETRY_MS);
      }
      return;
    }
    loaded.current = true;
    setD(data ?? null);
    if (data) saveOffline("diet", token, data);
  }, [token]);

  useEffect(() => {
    load();
  }, [load, attempt]);

  useDocumentTitle(d ? `${d.receipt_no} ${d.name} – ${gym.name} Diet Plan` : null);

  // Keep checking until paid, and until the trainer has written a custom plan.
  const waiting = !!d && (d.status === "pending" || d.status === "verifying" || (d.status === "paid" && !d.plan?.trim()));
  useEffect(() => {
    if (!waiting) return;
    const id = setInterval(load, POLL_MS);
    return () => clearInterval(id);
  }, [waiting, load]);

  const buyCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { data, error } = await createClient().rpc("create_diet_followup", { p_token: token, p_notes: notes }).single<{ receipt_no: string; token: string }>();
    if (error || !data) {
      setBusy(false);
      return setError(error?.message ?? "Something went wrong. Please try again.");
    }
    writeJSON(KEYS.diets, [{ token: data.token, receiptNo: data.receipt_no }, ...readJSON<{ token: string }[]>(KEYS.diets, [])].slice(0, 20));
    router.push(`/diet/${data.token}`);
  };

  if (d === undefined) return <div className="mx-auto h-[32rem] max-w-3xl animate-pulse bg-brand-card" />;

  if (!d) {
    return (
      <div className="card mx-auto max-w-md text-center">
        <p className="font-display text-3xl tracking-wide">Plan not found</p>
        <p className="mt-2 text-sm text-fg/70">Check the link, or contact the gym with your mobile number.</p>
        <Link href="/#diet" className="btn-primary mt-6">
          <ArrowLeft className="h-4 w-4" /> Back
        </Link>
      </div>
    );
  }

  const firstName = d.name.split(" ")[0];
  const isCustom = d.kind === "custom";
  const paid = d.status === "paid";
  const whatsapp = gym.whatsapp
    ? `https://wa.me/${gym.whatsapp}?text=${encodeURIComponent(`Hi, I bought a custom diet plan (${d.receipt_no}). My name is ${d.name}.`)}`
    : "";

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Status */}
      {d.status === "cancelled" ? (
        <StatusBar Icon={XCircle} cls="border-brand-line bg-fg/5 text-fg/70" title="This request was cancelled" text="Please contact the gym if you've already paid." />
      ) : d.status === "verifying" ? (
        <StatusBar Icon={Clock} cls="border-amber-500 bg-amber-500/10 text-amber-500" title="Payment being verified" text={`We're checking UTR ${d.utr}. Your plan appears here once it's confirmed.`} />
      ) : d.status === "pending" ? (
        <StatusBar Icon={Clock} cls="border-brand-red bg-brand-red/10 text-brand-red" title={`Pay ${rupees(d.total)} to unlock your plan`} text="Pay with UPI below and enter your transaction ID." />
      ) : null}

      {d.status === "pending" && <PaymentPanel amount={d.total} receiptNo={d.receipt_no} token={token} utrFunction="submit_utr" onSubmitted={load} />}

      {/* Plan */}
      <article className="overflow-hidden border border-brand-line bg-brand-card print:border-black/20">
        <div className="h-2 bg-brand-red" />
        <div className="p-5 sm:p-8">
          <header className="flex flex-col justify-between gap-3 border-b border-brand-line pb-5 sm:flex-row sm:items-start">
            <div>
              <p className="font-display text-3xl tracking-wider">
                KESH <span className="text-brand-red">FITNESS</span>
              </p>
              <p className="mt-1 text-xs text-brand-muted">{isCustom ? "Custom diet plan" : "Weight gain diet plan"}</p>
            </div>
            <div className="text-sm sm:text-right">
              <p className="font-semibold">{d.name}</p>
              <p className="text-brand-muted">
                {d.weight_kg} kg → {d.weight_kg + d.goal_kg} kg · {d.diet === "veg" ? "Veg" : "Non-veg"}
              </p>
              <p className="font-mono text-xs text-brand-muted">{d.receipt_no}</p>
            </div>
          </header>

          <div className="pt-5">
            {paid && d.plan?.trim() ? (
              <>
                <p className="mb-4 text-sm text-fg/75">
                  Here&apos;s your plan, {firstName}. Stick to it for 2–3 weeks before judging results.
                  {d.plan_updated_at && <span className="text-brand-muted"> Updated by the trainer {formatIST(d.plan_updated_at)}.</span>}
                </p>
                <DietPlanText text={d.plan} />
              </>
            ) : paid ? (
              <div className="py-8 text-center">
                <Sparkles className="mx-auto h-10 w-10 text-brand-red" strokeWidth={1.5} />
                <p className="mt-3 font-display text-2xl tracking-wide">Your trainer is writing your plan</p>
                <p className="mx-auto mt-1 max-w-md text-sm text-fg/70">It will appear here by itself. Keep this page saved, and contact the trainer below if you have questions.</p>
              </div>
            ) : (
              <p className="py-8 text-center text-sm text-brand-muted">Your plan unlocks here once your payment is confirmed.</p>
            )}
            {isCustom && d.notes && (
              <p className="mt-5 border-l-2 border-brand-line pl-3 text-xs text-brand-muted">You asked for: {d.notes}</p>
            )}
          </div>
        </div>
      </article>

      {/* Custom plan buyers can contact the trainer */}
      {paid && isCustom && (gym.whatsapp || gym.phone || gym.email) && (
        <div className="card print:hidden">
          <p className="text-xs font-bold uppercase tracking-widest text-brand-red">Talk to your trainer</p>
          <p className="mt-1 text-sm text-fg/75">Message about your plan, progress or changes. Mention your receipt number {d.receipt_no}.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {whatsapp && (
              <a href={whatsapp} target="_blank" rel="noreferrer" className="btn-primary btn-sm">
                <MessageCircle className="h-4 w-4" /> WhatsApp
              </a>
            )}
            {gym.phone && (
              <a href={`tel:${gym.phone.replace(/\s/g, "")}`} className="btn-ghost btn-sm">
                <Phone className="h-4 w-4" /> {gym.phone}
              </a>
            )}
            {gym.email && (
              <a href={`mailto:${gym.email}?subject=${encodeURIComponent(`Custom diet plan ${d.receipt_no}`)}`} className="btn-ghost btn-sm">
                <Mail className="h-4 w-4" /> Email
              </a>
            )}
          </div>
        </div>
      )}

      {/* Custom plans already bought from this plan */}
      {d.followups.length > 0 && (
        <div className="print:hidden">
          <p className="label">Your custom plans</p>
          <ul className="divide-y divide-brand-line border border-brand-line">
            {d.followups.map((f) => (
              <li key={f.token}>
                <Link href={`/diet/${f.token}`} className="flex items-center gap-3 bg-brand-card px-4 py-3 text-sm transition hover:bg-fg/5">
                  <span className="flex-1">
                    <span className="font-mono">{f.receipt_no}</span>
                    <span className="block text-xs text-brand-muted">{formatIST(f.created_at)}</span>
                  </span>
                  <span className="text-xs uppercase tracking-wider text-brand-muted">{f.status === "paid" ? "Paid" : f.status === "verifying" ? "Verifying" : "Unpaid"}</span>
                  <ChevronRight className="h-4 w-4 text-brand-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Upsell: custom plan + trainer contact */}
      {paid && diet.enabled && (
        <form onSubmit={buyCustom} className="card border-brand-red/60 print:hidden">
          <p className="text-xs font-bold uppercase tracking-widest text-brand-red">Need more?</p>
          <p className="mt-1 font-display text-3xl tracking-wide">Custom plan + talk to the trainer · {rupees(diet.price)}</p>
          <p className="mt-1 text-sm text-fg/75">{diet.customText}</p>
          <label htmlFor="d-custom" className="label mt-4">What should your new plan include?</label>
          <textarea
            id="d-custom"
            className="input resize-y"
            rows={3}
            maxLength={800}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. I'm not gaining after 4 weeks, I work night shifts, no milk…"
            required
          />
          {error && <p className="mt-2 text-sm text-brand-red">{error}</p>}
          <button type="submit" disabled={busy} className="btn-primary mt-3">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Pay {rupees(diet.price)} for a custom plan
          </button>
        </form>
      )}

      <div className="flex flex-wrap gap-3 print:hidden">
        {paid && d.plan?.trim() && (
          <button onClick={() => window.print()} className="btn-primary">
            <Printer className="h-4 w-4" /> Print / Save PDF
          </button>
        )}
        <Link href="/#diet" className="btn-ghost">
          <ArrowLeft className="h-4 w-4" /> Home
        </Link>
      </div>
      <p className="text-xs text-brand-muted print:hidden">Save this link. Your plans are also listed in the Weight Gain section on this phone.</p>
    </div>
  );
}

function StatusBar({ Icon, cls, title, text }: { Icon: typeof Clock; cls: string; title: string; text: string }) {
  return (
    <div className={`flex items-start gap-3 border-l-4 p-4 print:hidden ${cls}`}>
      <Icon className="mt-0.5 h-5 w-5 shrink-0" />
      <div>
        <p className="font-semibold">{title}</p>
        <p className="mt-0.5 text-sm text-fg/70">{text}</p>
      </div>
    </div>
  );
}
