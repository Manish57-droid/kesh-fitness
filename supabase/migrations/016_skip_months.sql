-- Kesh Fitness · migration 016: skip monthly fees (members on a break)
-- Run AFTER 015_push_notifications.sql. Paste into Supabase → SQL Editor → New query → Run.
-- Safe to run again.
--
-- • Admin → Active Members → "Skip months": moves the member's due date forward by 1–12 months
--   without a bill, e.g. someone paid till 1 Mar who pauses Mar–May is next due 1 Jun.
-- • Every skip is kept with its reason, so the admin can see why the due date moved,
--   and the latest one can be undone.

create table if not exists public.member_skips (
  id bigint generated always as identity primary key,
  member_id bigint not null references public.members (id) on delete cascade,
  from_date date not null, -- due date before the skip
  to_date date not null, -- due date after the skip
  months integer not null check (months between 1 and 12),
  reason text check (char_length(reason) <= 200),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists member_skips_member_idx on public.member_skips (member_id, created_at desc);

alter table public.member_skips enable row level security;
drop policy if exists "skips: admin read" on public.member_skips;
create policy "skips: admin read" on public.member_skips
  for select to authenticated using (public.is_admin());
-- Changes only through the functions below, which keep the member's due date in step.
revoke insert, update, delete on public.member_skips from anon, authenticated;

-- Skip `p_months` months from the member's current due date (today if they were never billed).
create or replace function public.admin_skip_months(p_member_id bigint, p_months integer, p_reason text default null)
returns public.members
language plpgsql security definer set search_path = public as $$
declare
  v_member public.members%rowtype;
  v_from date;
  v_to date;
begin
  if not public.is_admin() then raise exception 'Only admins can skip fees.'; end if;
  if p_months is null or p_months < 1 or p_months > 12 then raise exception 'Choose between 1 and 12 months.'; end if;

  select * into v_member from public.members where id = p_member_id for update;
  if not found then raise exception 'Member not found.'; end if;

  v_from := coalesce(v_member.paid_until, (now() at time zone 'Asia/Kolkata')::date);
  v_to := (v_from + make_interval(months => p_months))::date;

  insert into public.member_skips (member_id, from_date, to_date, months, reason, created_by)
  values (p_member_id, v_from, v_to, p_months, nullif(left(trim(coalesce(p_reason, '')), 200), ''), auth.uid());

  update public.members set paid_until = v_to where id = p_member_id
  returning * into v_member;
  return v_member;
end;
$$;
grant execute on function public.admin_skip_months(bigint, integer, text) to authenticated;

-- Undo a skip. Only while the due date hasn't moved since (no payment or later skip on top).
create or replace function public.admin_undo_skip(p_id bigint)
returns public.members
language plpgsql security definer set search_path = public as $$
declare
  v_skip public.member_skips%rowtype;
  v_member public.members%rowtype;
begin
  if not public.is_admin() then raise exception 'Only admins can undo skips.'; end if;

  select * into v_skip from public.member_skips where id = p_id;
  if not found then raise exception 'This skip was already undone.'; end if;

  select * into v_member from public.members where id = v_skip.member_id for update;
  if v_member.paid_until is distinct from v_skip.to_date then
    raise exception 'The due date has changed since this skip (a payment or another skip). Edit the member''s "Paid till" date instead.';
  end if;

  delete from public.member_skips where id = p_id;
  update public.members set paid_until = v_skip.from_date where id = v_skip.member_id
  returning * into v_member;
  return v_member;
end;
$$;
grant execute on function public.admin_undo_skip(bigint) to authenticated;
