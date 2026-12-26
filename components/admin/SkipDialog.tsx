"use client";
import { useEffect, useState } from "react";
import { ArrowRight, CalendarOff, Loader2, Undo2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { addMonths, formatDay, pendingMonths, timeAgo } from "@/lib/format";
import type { Member, MemberSkip } from "@/lib/types";

type Props = {
  member: Member;
  today: string;
  onClose: () => void;
  /** After a skip or undo, with the member's new due date. */
  onSaved: (member: Member, message: string) => void;
};

const REASONS = ["Out of town", "Injury / medical", "Exams", "Festival / family", "Work"];
const SETUP_MSG = "Skipping isn't set up yet. Run supabase/migrations/016_skip_months.sql in the Supabase SQL Editor.";
const isSetupError = (code?: string) => code === "PGRST202" || code === "42P01" || code === "PGRST205";

const plural = (n: number) => `${n} month${n === 1 ? "" : "s"}`;

/** Admin: let a member skip monthly fees while on a break, without a bill. */
export default function SkipDialog({ member, today, onClose, onSaved }: Props) {
  const from = member.paid_until ?? today;
  const overdue = member.paid_until ? pendingMonths(member.paid_until, today, 12) : 0;
  const [months, setMonths] = useState(Math.max(1, overdue));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [history, setHistory] = useState<MemberSkip[] | null>(null);

  useEffect(() => {
    createClient()
      .from("member_skips")
      .select("*")
      .eq("member_id", member.id)
      .order("created_at", { ascending: false })
      .limit(10)
      .then(({ data, error }) => {
        if (error && isSetupError(error.code)) setError(SETUP_MSG);
        setHistory((data as MemberSkip[]) ?? []);
      });
  }, [member.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const to = addMonths(from, months);

  const skip = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { data, error } = await createClient()
      .rpc("admin_skip_months", { p_member_id: member.id, p_months: months, p_reason: reason.trim() || null })
      .single<Member>();
    setBusy(false);
    if (error || !data) return setError(isSetupError(error?.code) ? SETUP_MSG : error?.message ?? "Couldn't skip.");
    onSaved(data, `${plural(months)} skipped for ${member.name} · next due ${formatDay(data.paid_until ?? to)}.`);
  };

  const undo = async (s: MemberSkip) => {
    if (!confirm(`Undo this skip? ${member.name}'s due date goes back to ${formatDay(s.from_date)}.`)) return;
    setBusy(true);
    setError("");
    const { data, error } = await createClient().rpc("admin_undo_skip", { p_id: s.id }).single<Member>();
    setBusy(false);
    if (error || !data) return setError(error?.message ?? "Couldn't undo.");
    onSaved(data, `Skip undone for ${member.name} · due ${formatDay(s.from_date)} again.`);
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-label={`Skip months for ${member.name}`}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[94svh] w-full flex-col border border-brand-line bg-brand-card sm:max-w-lg"
      >
        <div className="flex items-center justify-between border-b border-brand-line px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <h2 className="font-display text-2xl tracking-wide">Skip months</h2>
            <p className="truncate text-xs text-brand-muted">
              {member.name} · {member.phone}
              {member.paid_until ? ` · due ${formatDay(member.paid_until)}` : " · not billed yet"}
            </p>
          </div>
          <button type="button" onClick={onClose} className="-mr-2 p-2 text-brand-muted hover:text-fg" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={skip} className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
          <p className="text-sm text-fg/70">
            For members on a break. Moves the due date forward without a bill, so these months are free and never show as
            due.
          </p>

          {overdue > 0 && (
            <p className="border-l-4 border-amber-500 bg-amber-500/10 px-3 py-2 text-sm">
              {plural(overdue)} pending since {formatDay(member.paid_until!)}. If they didn&apos;t come in that time, skip{" "}
              {overdue === 1 ? "it" : "them"}.
            </p>
          )}

          <div>
            <p className="label">How many months?</p>
            <div className="grid grid-cols-6 gap-2">
              {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setMonths(n)}
                  aria-pressed={months === n}
                  className={`border py-2 text-sm font-semibold transition ${
                    months === n ? "border-brand-red bg-brand-red text-white" : "border-brand-line text-fg/70 hover:text-fg"
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border border-brand-line bg-fg/5 px-4 py-3">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-brand-muted">{member.paid_until ? "Due now" : "From today"}</p>
              <p className="font-semibold">{formatDay(from)}</p>
            </div>
            <ArrowRight className="h-4 w-4 text-brand-red" />
            <div>
              <p className="text-[11px] uppercase tracking-wider text-brand-muted">Next due</p>
              <p className="font-semibold text-emerald-500">{formatDay(to)}</p>
            </div>
            <p className="w-full text-xs text-brand-muted">{plural(months)} free · no bill, nothing added to Transactions.</p>
          </div>

          <div>
            <label htmlFor="skip-reason" className="label">
              Reason (optional)
            </label>
            <input
              id="skip-reason"
              className="input"
              placeholder="e.g. Out of town"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={200}
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReason(r)}
                  className="border border-brand-line px-2 py-1 text-xs text-fg/70 transition hover:border-brand-red hover:text-fg"
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          {error && <p className="text-sm text-brand-red">{error}</p>}

          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="btn-primary flex-1">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarOff className="h-4 w-4" />}
              Skip {plural(months)}
            </button>
            <button type="button" onClick={onClose} className="btn-ghost">
              Cancel
            </button>
          </div>

          {history && history.length > 0 && (
            <div className="border-t border-brand-line pt-4">
              <p className="label">Skipped before</p>
              <ul className="divide-y divide-brand-line border border-brand-line">
                {history.map((s, i) => (
                  <li key={s.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                    <div className="min-w-0 flex-1">
                      <p>
                        <span className="font-semibold">{plural(s.months)}</span> · {formatDay(s.from_date)} → {formatDay(s.to_date)}
                      </p>
                      <p className="truncate text-xs text-brand-muted" suppressHydrationWarning>
                        {s.reason ? `${s.reason} · ` : ""}
                        {timeAgo(s.created_at)}
                      </p>
                    </div>
                    {/* Only the latest skip, and only while it's still what set the due date. */}
                    {i === 0 && member.paid_until === s.to_date && (
                      <button type="button" onClick={() => undo(s)} disabled={busy} className="btn-ghost btn-sm shrink-0">
                        <Undo2 className="h-3.5 w-3.5" /> Undo
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
