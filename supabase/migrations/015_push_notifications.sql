-- Kesh Fitness · migration 015: push notifications for announcements
-- Run AFTER 014_weight_gain_diet.sql. Paste into Supabase → SQL Editor → New query → Run.
-- Safe to run again.
--
-- • Visitors tap the bell → "Turn on alerts" to get a phone notification for each announcement,
--   even when the website or app is closed. Each phone/browser that allows it is saved here.
-- • Admin → Announcements sends the notification to every saved phone (app/api/push/announce).
--   Phones that turned alerts off or uninstalled the app are removed automatically.

-- Admin check, same as in schema.sql. Repeated here so this file also runs on a database where it's missing.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create table if not exists public.push_subscriptions (
  id bigint generated always as identity primary key,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  user_agent text check (char_length(user_agent) <= 300),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;

-- Only the admin reads them (to send) and removes dead ones. Visitors use the functions below.
drop policy if exists "push: admin read" on public.push_subscriptions;
create policy "push: admin read" on public.push_subscriptions
  for select to authenticated using (public.is_admin());
drop policy if exists "push: admin delete" on public.push_subscriptions;
create policy "push: admin delete" on public.push_subscriptions
  for delete to authenticated using (public.is_admin());
revoke insert, update on public.push_subscriptions from anon, authenticated;

-- A phone turns alerts on (or confirms they're still on).
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(p_endpoint, '') !~ '^https://' or char_length(p_endpoint) > 1000 then raise exception 'Invalid subscription.'; end if;
  if char_length(coalesce(p_p256dh, '')) not between 1 and 200 or char_length(coalesce(p_auth, '')) not between 1 and 100 then
    raise exception 'Invalid subscription.';
  end if;
  insert into public.push_subscriptions (endpoint, p256dh, auth, user_agent)
  values (p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
    set p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent, last_seen_at = now();
end;
$$;
grant execute on function public.save_push_subscription(text, text, text, text) to anon, authenticated;

-- A phone turns alerts off. Only someone holding the endpoint (that phone) can remove it.
create or replace function public.remove_push_subscription(p_endpoint text)
returns void
language sql security definer set search_path = public as $$
  delete from public.push_subscriptions where endpoint = p_endpoint;
$$;
grant execute on function public.remove_push_subscription(text) to anon, authenticated;
