"use client";
import { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, Loader2, MessageCircle, Pencil, Phone, RotateCcw, Save, Search, X } from "lucide-react";
import DietPlanText from "../diet/DietPlanText";
import { createClient } from "@/lib/supabase/client";
import { formatIST } from "@/lib/format";
import { rupees } from "@/lib/site";
import type { DietRequest, DietTemplate, OrderStatus } from "@/lib/types";

type Filter = "all" | "verify" | "needs_plan" | "paid" | "unpaid";

const STATUS: Record<OrderStatus, { label: string; cls: string }> = {
  paid: { label: "Paid", cls: "bg-emerald-600 text-white" },
  verifying: { label: "Verify UTR", cls: "bg-amber-500 text-black" },
  pending: { label: "Unpaid", cls: "bg-brand-red text-white" },
  cancelled: { label: "Cancelled", cls: "bg-fg/15 text-fg" },
};

const statusOf = (r: DietRequest): OrderStatus => r.order?.status ?? "pending";
const needsPlan = (r: DietRequest) => statusOf(r) === "paid" && !r.plan.trim();

const FILTERS: { id: Filter; label: string; test: (r: DietRequest) => boolean }[] = [
  { id: "all", label: "All", test: (r) => statusOf(r) !== "cancelled" },
  { id: "verify", label: "To verify", test: (r) => statusOf(r) === "verifying" },
  { id: "needs_plan", label: "Needs plan", test: needsPlan },
  { id: "paid", label: "Paid", test: (r) => statusOf(r) === "paid" },
  { id: "unpaid", label: "Unpaid", test: (r) => statusOf(r) === "pending" },
];

const PLACEHOLDERS = "{name} {weight} {target} {gain} {calories} {protein} {water} {weeks}";

/** Admin: diet plan purchases (confirm payment, edit each plan) and the plan templates. */
export default function DietAdminView({ initial, templates: initialTemplates }: { initial: DietRequest[]; templates: DietTemplate[] }) {
  const [tab, setTab] = useState<"requests" | "templates">("requests");
  const [requests, setRequests] = useState(initial);
  const [templates, setTemplates] = useState(initialTemplates);
  const [filter, setFilter] = useState<Filter>(() => (initial.some(needsPlan) ? "needs_plan" : "all"));
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<DietRequest | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState("");

  useEffect(() => setRequests(initial), [initial]);
  useEffect(() => setTemplates(initialTemplates), [initialTemplates]);

  const q = query.trim().toLowerCase();
  const base = q ? requests.filter((r) => r.name.toLowerCase().includes(q) || r.phone.includes(q) || r.order?.receipt_no.toLowerCase().includes(q)) : requests;
  const active = FILTERS.find((f) => f.id === filter)!;
  const shown = base.filter(active.test);

  const reload = async (id: number) => {
    const { data } = await createClient().from("diet_requests").select("*, order:orders(*)").eq("id", id).single();
    if (data) setRequests((list) => list.map((r) => (r.id === id ? (data as DietRequest) : r)));
  };

  const confirmPaid = async (r: DietRequest) => {
    if (!r.order) return;
    if (!confirm(`Did you receive ${rupees(r.order.total)} with UTR ${r.order.utr ?? "(none)"} in Paytm?`)) return;
    setBusyId(r.id);
    setError("");
    const { error } = await createClient().rpc("admin_set_order_status", { p_id: r.order.id, p_status: "paid" });
    if (error) setError(error.message);
    await reload(r.id);
    setBusyId(null);
  };

  const cancel = async (r: DietRequest) => {
    if (!r.order || !confirm(`Cancel ${r.order.receipt_no}?`)) return;
    setBusyId(r.id);
    setError("");
    const { error } = await createClient().rpc("admin_set_order_status", { p_id: r.order.id, p_status: "cancelled" });
    if (error) setError(error.message);
    await reload(r.id);
    setBusyId(null);
  };

  const savePlan = async (r: DietRequest, plan: string) => {
    const { data, error } = await createClient()
      .from("diet_requests")
      .update({ plan, plan_updated_at: new Date().toISOString() })
      .eq("id", r.id)
      .select("*, order:orders(*)")
      .single();
    if (error) return error.message;
    setRequests((list) => list.map((x) => (x.id === r.id ? (data as DietRequest) : x)));
    setEditing(null);
    return "";
  };

  return (
    <div>
      <div className="flex gap-2 border-b border-brand-line">
        {([
          ["requests", `Requests · ${requests.filter((r) => statusOf(r) !== "cancelled").length}`],
          ["templates", "Plan templates"],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`-mb-px border-b-2 px-4 py-3 text-xs font-semibold uppercase tracking-wider transition ${tab === id ? "border-brand-red text-brand-red" : "border-transparent text-fg/60 hover:text-fg"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "templates" ? (
        <Templates templates={templates} onSaved={(t) => setTemplates((list) => list.map((x) => (x.id === t.id ? t : x)))} />
      ) : (
        <>
          <div className="relative mt-5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-muted" />
            <input className="input pl-9" placeholder="Search name, phone or receipt" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                className={`shrink-0 border px-3 py-2 text-xs font-semibold uppercase tracking-wider transition ${
                  filter === f.id ? "border-brand-red text-brand-red" : "border-brand-line text-fg/60 hover:text-fg"
                }`}
              >
                {f.label} · {base.filter(f.test).length}
              </button>
            ))}
          </div>
          {error && <p className="mt-3 text-sm text-brand-red">{error}</p>}

          {shown.length === 0 ? (
            <p className="mt-6 border border-dashed border-brand-line px-4 py-12 text-center text-sm text-brand-muted">No diet plan requests here.</p>
          ) : (
            <ul className="mt-4 grid gap-3 lg:grid-cols-2">
              {shown.map((r) => {
                const status = statusOf(r);
                const s = STATUS[status];
                const open = status === "pending" || status === "verifying";
                return (
                  <li key={r.id} className={`card flex flex-col p-4 sm:p-5 ${needsPlan(r) ? "border-l-4 border-l-brand-red" : status === "verifying" ? "border-l-4 border-l-amber-500" : ""}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 font-semibold">
                          <span className={`shrink-0 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${r.kind === "custom" ? "bg-brand-red text-white" : "bg-brand-red/15 text-brand-red"}`}>
                            {r.kind === "custom" ? "Custom" : "Starter"}
                          </span>
                          <span className="truncate">{r.name}</span>
                        </p>
                        <p className="text-[11px] text-brand-muted">
                          {r.order?.receipt_no} · {formatIST(r.created_at)}
                        </p>
                      </div>
                      <span className={`shrink-0 px-2 py-1 text-[10px] font-bold uppercase tracking-wider ${s.cls}`}>{s.label}</span>
                    </div>

                    <p className="mt-3 text-sm">
                      <span className="font-display text-2xl">{r.weight_kg} → {r.weight_kg + r.goal_kg} kg</span>
                      <span className="ml-2 text-brand-muted">{r.diet === "veg" ? "Veg" : "Non-veg"}</span>
                    </p>
                    <p className="text-xs text-brand-muted">
                      {[r.age && `${r.age} yrs`, r.gender, r.height_cm && `${r.height_cm} cm`].filter(Boolean).join(" · ")}
                    </p>
                    {r.notes && <p className="mt-2 bg-fg/5 px-3 py-2 text-xs">“{r.notes}”</p>}
                    {r.order?.utr && (
                      <p className="mt-2 text-xs">
                        UTR: <span className="select-all font-mono font-semibold">{r.order.utr}</span>
                      </p>
                    )}
                    {needsPlan(r) && <p className="mt-2 text-xs font-semibold text-brand-red">Paid. Write this person&apos;s plan.</p>}

                    <div className="mt-4 flex flex-wrap gap-2 border-t border-brand-line pt-4">
                      {open && (
                        <button onClick={() => confirmPaid(r)} disabled={busyId === r.id} className="btn-primary btn-sm">
                          {busyId === r.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Confirm paid
                        </button>
                      )}
                      <button onClick={() => setEditing(r)} className={needsPlan(r) ? "btn-primary btn-sm" : "btn-ghost btn-sm"}>
                        <Pencil className="h-3.5 w-3.5" /> {r.plan.trim() ? "Edit plan" : "Write plan"}
                      </button>
                      <a href={`https://wa.me/91${r.phone.replace(/\D/g, "").slice(-10)}`} target="_blank" rel="noreferrer" className="btn-ghost btn-sm" title="WhatsApp">
                        <MessageCircle className="h-3.5 w-3.5" />
                      </a>
                      <a href={`tel:${r.phone.replace(/\s/g, "")}`} className="btn-ghost btn-sm">
                        <Phone className="h-3.5 w-3.5" /> {r.phone}
                      </a>
                      {r.order && (
                        <a href={`/diet/${r.order.token}`} target="_blank" rel="noreferrer" className="btn-ghost btn-sm" title="Open the visitor's plan page">
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                      {status !== "cancelled" && status !== "paid" && (
                        <button onClick={() => cancel(r)} disabled={busyId === r.id} className="btn-ghost btn-sm text-brand-red">
                          <X className="h-3.5 w-3.5" /> Cancel
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-6 text-xs text-brand-muted">
            Payments also appear in Transactions. Deleting one there removes the request here too.
          </p>
        </>
      )}

      {editing && <PlanEditor request={editing} onClose={() => setEditing(null)} onSave={(plan) => savePlan(editing, plan)} />}
    </div>
  );
}

/** Edit one person's plan, with a live preview. */
function PlanEditor({
  request: r,
  onClose,
  onSave,
}: {
  request: DietRequest;
  onClose: () => void;
  onSave: (plan: string) => Promise<string>;
}) {
  const [plan, setPlan] = useState(r.plan);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const save = async () => {
    setBusy(true);
    setError(await onSave(plan));
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 sm:items-center sm:p-4" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="flex max-h-[94svh] w-full flex-col border border-brand-line bg-brand-card sm:max-w-3xl">
        <div className="flex items-center justify-between border-b border-brand-line px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <h2 className="font-display text-2xl tracking-wide">{r.kind === "custom" ? "Custom plan" : "Diet plan"}</h2>
            <p className="truncate text-xs text-brand-muted">
              {r.name} · {r.weight_kg} → {r.weight_kg + r.goal_kg} kg · {r.diet === "veg" ? "Veg" : "Non-veg"}
            </p>
          </div>
          <button type="button" onClick={onClose} className="-mr-2 p-2 text-brand-muted hover:text-fg" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-6">
          {r.notes && <p className="bg-fg/5 px-3 py-2 text-sm">They asked: “{r.notes}”</p>}
          <div className="flex gap-2">
            <button type="button" onClick={() => setPreview(false)} className={`btn-sm ${preview ? "btn-ghost" : "btn-primary"}`}>Edit</button>
            <button type="button" onClick={() => setPreview(true)} className={`btn-sm ${preview ? "btn-primary" : "btn-ghost"}`}>Preview</button>
          </div>
          {preview ? (
            plan.trim() ? <DietPlanText text={plan} /> : <p className="text-sm text-brand-muted">Nothing written yet.</p>
          ) : (
            <>
              <textarea className="input min-h-[50svh] resize-y font-mono text-sm" value={plan} onChange={(e) => setPlan(e.target.value)} />
              <p className="text-xs text-brand-muted">
                Start a section with <code>## Heading</code> and list items with <code>- item</code>. The visitor sees changes as soon as you save.
              </p>
            </>
          )}
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-brand-line p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-6 sm:pb-4">
          <p className="min-w-0 text-sm text-brand-red">{error}</p>
          <div className="flex shrink-0 gap-2">
            <button type="button" onClick={onClose} className="btn-ghost btn-sm">Cancel</button>
            <button type="button" onClick={save} disabled={busy} className="btn-primary btn-sm">
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Save plan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Templates per weight range; new starter plans are made from these. */
function Templates({ templates, onSaved }: { templates: DietTemplate[]; onSaved: (t: DietTemplate) => void }) {
  const [openId, setOpenId] = useState(templates[0]?.id ?? "");
  const [diet, setDiet] = useState<"veg" | "nonveg">("veg");
  const current = templates.find((t) => t.id === openId);
  const [text, setText] = useState(current?.[diet] ?? "");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => setText(current?.[diet] ?? ""), [current, diet]);

  if (templates.length === 0) {
    return <p className="mt-6 border border-dashed border-brand-line px-4 py-12 text-center text-sm text-brand-muted">No templates found. Run migration 014 again.</p>;
  }

  const dirty = !!current && text !== current[diet];

  const save = async () => {
    if (!current) return;
    setBusy(true);
    setNotice("");
    const { data, error } = await createClient().from("diet_templates").update({ [diet]: text }).eq("id", current.id).select().single();
    setBusy(false);
    if (error) return setNotice(error.message);
    onSaved(data as DietTemplate);
    setNotice("Saved. New plans in this range use it.");
  };

  return (
    <div className="mt-5 space-y-4">
      <p className="text-sm text-fg/70">
        New starter plans are made from the template for the visitor&apos;s weight. Changing a template doesn&apos;t change plans already sent; edit those
        under Requests. These words are replaced with each person&apos;s numbers: <code className="text-xs text-brand-red">{PLACEHOLDERS}</code>
      </p>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {templates.map((t) => (
          <button
            key={t.id}
            onClick={() => setOpenId(t.id)}
            className={`shrink-0 border px-3 py-2 text-xs font-semibold uppercase tracking-wider transition ${openId === t.id ? "border-brand-red text-brand-red" : "border-brand-line text-fg/60 hover:text-fg"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="grid max-w-sm grid-cols-2 gap-2">
        {(["veg", "nonveg"] as const).map((d) => (
          <button
            key={d}
            onClick={() => setDiet(d)}
            className={`border p-2 text-sm font-semibold transition ${diet === d ? "border-brand-red bg-brand-red/[0.08]" : "border-brand-line hover:border-fg/40"}`}
          >
            {d === "veg" ? "Veg" : "Non-veg"}
          </button>
        ))}
      </div>
      <textarea className="input min-h-[55svh] resize-y font-mono text-sm" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={save} disabled={!dirty || busy} className="btn-primary btn-sm">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Save template
        </button>
        {dirty && (
          <button onClick={() => setText(current?.[diet] ?? "")} className="btn-ghost btn-sm">
            <RotateCcw className="h-3.5 w-3.5" /> Discard
          </button>
        )}
        {notice && <p className="text-sm text-emerald-500">{notice}</p>}
      </div>
    </div>
  );
}
