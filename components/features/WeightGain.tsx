"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronLeft, ChevronRight, Droplets, Flame, Loader2, Lock, ReceiptText, Timer, Beef } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { KEYS, readJSON, writeJSON } from "@/lib/storage";
import { GOALS, WEIGHT_MAX, WEIGHT_MIN, dietTargets } from "@/lib/diet";
import { rupees } from "@/lib/site";
import type { SiteContent } from "@/lib/content";

type Saved = { token: string; receiptNo: string };
const TICK = 56; // px per kg on the weight ruler

/** Home page: paid weight-gain diet plan. Visitor picks weight and goal, fills details, pays by UPI. */
export default function WeightGain({ c }: { c: SiteContent["diet"] }) {
  const router = useRouter();
  const [weight, setWeight] = useState(50);
  const [goal, setGoal] = useState<number>(5);
  const [diet, setDiet] = useState<"veg" | "nonveg">("veg");
  const [form, setForm] = useState({ name: "", phone: "", age: "", gender: "", height: "", notes: "" });
  const [saved, setSaved] = useState<Saved[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ruler = useRef<HTMLDivElement>(null);
  const t = dietTargets(weight, goal);

  useEffect(() => {
    setSaved(readJSON<Saved[]>(KEYS.diets, []).slice(0, 5));
    const customer = readJSON<{ name?: string; phone?: string }>(KEYS.customer, {});
    setForm((f) => ({ ...f, name: customer.name ?? "", phone: customer.phone ?? "" }));
  }, []);

  const scrollToWeight = useCallback((w: number, smooth = true) => {
    ruler.current?.scrollTo({ left: (w - WEIGHT_MIN) * TICK, behavior: smooth ? "smooth" : "auto" });
  }, []);

  // Start the ruler on the default weight.
  useEffect(() => scrollToWeight(weight, false), []); // eslint-disable-line react-hooks/exhaustive-deps

  const onScroll = () => {
    const el = ruler.current;
    if (!el) return;
    const w = Math.min(WEIGHT_MAX, Math.max(WEIGHT_MIN, WEIGHT_MIN + Math.round(el.scrollLeft / TICK)));
    if (w !== weight) setWeight(w);
  };

  const step = (n: number) => scrollToWeight(Math.min(WEIGHT_MAX, Math.max(WEIGHT_MIN, weight + n)));

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSupabaseConfigured) return setError("Online diet plans aren't available yet. Please contact the gym.");
    setBusy(true);
    setError("");
    const phone = form.phone.trim();
    writeJSON(KEYS.customer, { ...readJSON(KEYS.customer, {}), name: form.name.trim(), phone });
    const { data, error } = await createClient()
      .rpc("create_diet_request", {
        p_name: form.name,
        p_phone: phone,
        p_age: form.age ? Number(form.age) : null,
        p_gender: form.gender,
        p_height: form.height ? Number(form.height) : null,
        p_weight: weight,
        p_goal: goal,
        p_diet: diet,
        p_notes: form.notes,
      })
      .single<{ receipt_no: string; token: string }>();
    if (error || !data) {
      setBusy(false);
      return setError(
        error?.code === "PGRST202" ? "Online diet plans aren't available yet. Please contact the gym." : error?.message ?? "Something went wrong. Please try again."
      );
    }
    writeJSON(KEYS.diets, [{ token: data.token, receiptNo: data.receipt_no }, ...readJSON<Saved[]>(KEYS.diets, [])].slice(0, 20));
    router.push(`/diet/${data.token}`);
  };

  const weights = Array.from({ length: WEIGHT_MAX - WEIGHT_MIN + 1 }, (_, i) => WEIGHT_MIN + i);

  return (
    <section id="diet" className="section relative overflow-hidden bg-brand-ink">
      <div className="container-x">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-14">
          {/* Pitch */}
          <div className="min-w-0">
            <p className="eyebrow">{c.eyebrow}</p>
            <h2 className="heading mt-5">
              {c.title} <span className="text-brand-red">{c.highlight}</span>
            </h2>
            <p className="mt-4 max-w-lg text-fg/70">{c.text}</p>
            <p className="mt-6 flex items-end gap-2">
              <span className="font-display text-6xl leading-none sm:text-7xl">{rupees(c.price)}</span>
              <span className="pb-1.5 text-sm text-brand-muted">one-time, per plan</span>
            </p>
            <ul className="mt-6 space-y-3">
              {c.perks.map((perk, i) => (
                <li key={i} className="flex items-start gap-3 text-sm text-fg/80">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-red" /> {perk}
                </li>
              ))}
            </ul>
            {c.customText && <p className="mt-6 border-l-2 border-brand-red pl-4 text-sm text-fg/70">{c.customText}</p>}

            {saved.length > 0 && (
              <div className="mt-8">
                <p className="label">Your diet plans on this phone</p>
                <ul className="divide-y divide-brand-line border border-brand-line">
                  {saved.map((s) => (
                    <li key={s.token}>
                      <Link href={`/diet/${s.token}`} className="flex items-center gap-2 bg-brand-card px-3 py-2.5 text-sm transition hover:bg-fg/5">
                        <ReceiptText className="h-4 w-4 text-brand-red" />
                        <span className="flex-1 font-mono">{s.receiptNo}</span>
                        <ChevronRight className="h-4 w-4 text-brand-muted" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Picker + form */}
          <form onSubmit={submit} className="card min-w-0 space-y-6 p-4 sm:p-6">
            <div>
              <p className="label">Your body weight</p>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => step(-1)} disabled={weight <= WEIGHT_MIN} className="icon-btn shrink-0" aria-label="1 kg less">
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <div className="relative min-w-0 flex-1">
                  {/* Centre marker */}
                  <div className="pointer-events-none absolute left-1/2 top-1 z-10 h-7 w-0.5 -translate-x-1/2 bg-brand-red" />
                  <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-10 bg-gradient-to-r from-brand-card to-transparent" />
                  <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l from-brand-card to-transparent" />
                  <div
                    ref={ruler}
                    onScroll={onScroll}
                    role="slider"
                    tabIndex={0}
                    aria-label="Body weight in kg"
                    aria-valuemin={WEIGHT_MIN}
                    aria-valuemax={WEIGHT_MAX}
                    aria-valuenow={weight}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowLeft") (e.preventDefault(), step(-1));
                      if (e.key === "ArrowRight") (e.preventDefault(), step(1));
                    }}
                    className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto py-2 outline-none focus-visible:ring-1 focus-visible:ring-brand-red"
                    style={{ paddingInline: `calc(50% - ${TICK / 2}px)` }}
                  >
                    {weights.map((w) => (
                      <button
                        key={w}
                        type="button"
                        tabIndex={-1}
                        onClick={() => scrollToWeight(w)}
                        style={{ width: TICK }}
                        className="flex shrink-0 snap-center flex-col items-center gap-1"
                      >
                        <span className="flex h-6 items-start">
                          <span className={`w-px bg-fg/40 ${w % 5 === 0 ? "h-6" : "h-3"}`} />
                        </span>
                        <span className={`text-sm tabular-nums transition ${w === weight ? "font-display text-2xl text-fg" : "text-brand-muted"}`}>{w}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <button type="button" onClick={() => step(1)} disabled={weight >= WEIGHT_MAX} className="icon-btn shrink-0" aria-label="1 kg more">
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-1 text-center text-xs text-brand-muted">Scroll or tap to choose · {weight} kg</p>
            </div>

            <div>
              <p className="label">How much do you want to gain?</p>
              <div className="grid grid-cols-5 gap-2">
                {GOALS.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGoal(g)}
                    className={`border py-2.5 text-center transition ${goal === g ? "border-brand-red bg-brand-red/[0.08]" : "border-brand-line hover:border-fg/40"}`}
                  >
                    <span className="block font-display text-xl leading-none">+{g}</span>
                    <span className="text-[10px] text-brand-muted">kg</span>
                  </button>
                ))}
              </div>
              <p className="mt-2 text-sm">
                Goal: <span className="font-semibold">{weight} kg → {weight + goal} kg</span>
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(["veg", "nonveg"] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDiet(d)}
                  className={`border p-3 text-sm font-semibold transition ${diet === d ? "border-brand-red bg-brand-red/[0.08]" : "border-brand-line hover:border-fg/40"}`}
                >
                  {d === "veg" ? "Vegetarian" : "Non-veg"}
                  <span className="block text-[11px] font-normal text-brand-muted">{d === "veg" ? "Milk, paneer, dal" : "Eggs, chicken, fish"}</span>
                </button>
              ))}
            </div>

            {/* Preview of the numbers in the plan */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { Icon: Flame, value: `${t.calories}`, label: "kcal / day" },
                { Icon: Beef, value: `${t.protein} g`, label: "protein / day" },
                { Icon: Droplets, value: `${t.water} L`, label: "water / day" },
                { Icon: Timer, value: `~${t.weeks}`, label: "weeks" },
              ].map(({ Icon, value, label }) => (
                <div key={label} className="border border-brand-line p-3">
                  <Icon className="h-4 w-4 text-brand-red" />
                  <p className="mt-1 font-display text-2xl leading-none">{value}</p>
                  <p className="text-[10px] uppercase tracking-wider text-brand-muted">{label}</p>
                </div>
              ))}
            </div>
            <p className="-mt-3 flex items-center gap-1.5 text-xs text-brand-muted">
              <Lock className="h-3 w-3" /> Your full meal-by-meal plan unlocks after payment.
            </p>

            <div className="grid gap-3 border-t border-brand-line pt-5 sm:grid-cols-2">
              <div>
                <label htmlFor="d-name" className="label">Name</label>
                <input id="d-name" className="input" value={form.name} onChange={set("name")} maxLength={60} autoComplete="name" required />
              </div>
              <div>
                <label htmlFor="d-phone" className="label">Mobile number</label>
                <input id="d-phone" className="input" type="tel" inputMode="tel" value={form.phone} onChange={set("phone")} autoComplete="tel" required />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="d-age" className="label">Age</label>
                  <input id="d-age" className="input" type="number" inputMode="numeric" min={12} max={80} value={form.age} onChange={set("age")} required />
                </div>
                <div>
                  <label htmlFor="d-height" className="label">Height (cm)</label>
                  <input id="d-height" className="input" type="number" inputMode="numeric" min={100} max={230} value={form.height} onChange={set("height")} placeholder="e.g. 170" />
                </div>
              </div>
              <div>
                <label htmlFor="d-gender" className="label">Gender</label>
                <select id="d-gender" className="input" value={form.gender} onChange={set("gender")} required>
                  <option value="">Choose</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="d-notes" className="label">Anything the trainer should know? (optional)</label>
                <textarea id="d-notes" className="input resize-y" rows={2} maxLength={800} value={form.notes} onChange={set("notes")} placeholder="Allergies, foods you don't eat, work timings…" />
              </div>
            </div>

            {error && <p className="text-sm text-brand-red">{error}</p>}
            <button type="submit" disabled={busy} className="btn-primary w-full">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Pay {rupees(c.price)} &amp; get my plan
            </button>
            <p className="-mt-3 text-center text-xs text-brand-muted">Pay by UPI on the next page. Your plan opens once the gym confirms the payment.</p>
          </form>
        </div>
      </div>
    </section>
  );
}
