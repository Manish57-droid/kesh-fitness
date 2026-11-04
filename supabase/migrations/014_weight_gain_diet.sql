-- Kesh Fitness · migration 014: paid weight-gain diet plans
-- Run AFTER 013_delete_orders.sql. Paste into Supabase → SQL Editor → New query → Run.
-- Safe to run again.
--
-- • Website → "Weight Gain for Beginners": a visitor picks their body weight and goal, fills in
--   their details and pays (₹499 by default, Admin → Website → Weight gain diet).
-- • Their plan is made from the template for their weight range (Admin → Diet plans → Templates)
--   and shown on their plan page once the admin confirms the payment. The admin can edit it.
-- • After that they can pay again for a custom plan, which also shows the trainer's contact details.
-- Payments are normal transactions (kind 'diet'), so they show up in Transactions and reports.

-- ── Transactions can be diet plans ─────────────────────────────────────────────
alter table public.orders drop constraint if exists orders_kind_check;
alter table public.orders
  add constraint orders_kind_check check (kind in ('product', 'bill', 'membership', 'diet'));

-- ── Templates, one per weight range ────────────────────────────────────────────
-- Placeholders filled in for each person: {name} {weight} {target} {gain} {calories} {protein} {water} {weeks}
create table if not exists public.diet_templates (
  id text primary key,
  label text not null,
  min_kg integer not null,
  max_kg integer not null,
  veg text not null default '',
  nonveg text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.diet_templates enable row level security;
drop policy if exists "diet templates: admin" on public.diet_templates;
create policy "diet templates: admin" on public.diet_templates
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.diet_templates from anon;

drop trigger if exists diet_templates_touch_updated_at on public.diet_templates;
create trigger diet_templates_touch_updated_at
  before update on public.diet_templates
  for each row execute function public.touch_updated_at();

-- ── One row per purchase ───────────────────────────────────────────────────────
create table if not exists public.diet_requests (
  id bigint generated always as identity primary key,
  order_id bigint not null unique references public.orders (id) on delete cascade,
  parent_id bigint references public.diet_requests (id) on delete set null,  -- the plan a custom request follows
  kind text not null default 'starter' check (kind in ('starter', 'custom')),
  name text not null check (char_length(name) between 1 and 60),
  phone text not null,
  age integer check (age between 12 and 80),
  gender text check (gender in ('male', 'female', 'other')),
  height_cm integer check (height_cm between 100 and 230),
  weight_kg integer not null check (weight_kg between 25 and 150),
  goal_kg integer not null check (goal_kg between 1 and 30),
  diet text not null check (diet in ('veg', 'nonveg')),
  notes text check (char_length(notes) <= 800),
  plan text not null default '',
  plan_updated_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists diet_requests_created_idx on public.diet_requests (created_at desc);

alter table public.diet_requests enable row level security;
drop policy if exists "diet requests: admin read" on public.diet_requests;
create policy "diet requests: admin read" on public.diet_requests
  for select to authenticated using (public.is_admin());
drop policy if exists "diet requests: admin update" on public.diet_requests;
create policy "diet requests: admin update" on public.diet_requests
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
revoke insert, delete on public.diet_requests from anon, authenticated;

-- ── Price and on/off switch from the website content ───────────────────────────
-- Fallbacks must match `diet` in lib/content.ts.
create or replace function public.diet_price()
returns integer
language sql stable security definer set search_path = public as $$
  select coalesce((select (data -> 'diet' ->> 'price')::integer from public.site_content where key = 'home'), 499);
$$;

create or replace function public.diet_open()
returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (data -> 'diet' ->> 'enabled')::boolean from public.site_content where key = 'home'), true);
$$;

-- Fills a template for one person. Keep the numbers in sync with dietTargets() in lib/diet.ts.
create or replace function public.build_diet_plan(p_name text, p_weight integer, p_goal integer, p_diet text)
returns text
language plpgsql stable security definer set search_path = public as $$
declare
  v_t public.diet_templates%rowtype;
  v_surplus integer := case when p_goal <= 3 then 300 when p_goal <= 5 then 400 when p_goal <= 8 then 500 else 600 end;
  v_calories integer := (round((p_weight * 32 + v_surplus) / 50.0) * 50)::integer;
  v_protein integer := round(p_weight * 1.6)::integer;
  v_water numeric := greatest(2.5, round(p_weight * 0.04 * 2) / 2.0);
  v_weeks integer := ceil(p_goal / 0.5)::integer;
  v_text text;
begin
  select * into v_t from public.diet_templates
  order by (p_weight between min_kg and max_kg) desc, least(abs(p_weight - min_kg), abs(p_weight - max_kg))
  limit 1;
  v_text := case when p_diet = 'veg' then v_t.veg else v_t.nonveg end;
  if coalesce(trim(v_text), '') = '' then
    return '';
  end if;
  return replace(replace(replace(replace(replace(replace(replace(replace(v_text,
    '{name}', split_part(trim(p_name), ' ', 1)),
    '{weight}', p_weight::text),
    '{target}', (p_weight + p_goal)::text),
    '{gain}', p_goal::text),
    '{calories}', v_calories::text),
    '{protein}', v_protein::text),
    '{water}', trim(trailing '.' from trim(trailing '0' from v_water::text))),
    '{weeks}', v_weeks::text);
end;
$$;
revoke all on function public.build_diet_plan(text, integer, integer, text) from public, anon, authenticated;

-- ── Visitor buys a plan (UPI) ──────────────────────────────────────────────────
create or replace function public.create_diet_request(
  p_name text, p_phone text, p_age integer, p_gender text, p_height integer,
  p_weight integer, p_goal integer, p_diet text, p_notes text
)
returns table (receipt_no text, token uuid)
language plpgsql security definer set search_path = public as $$
declare
  v_price integer := public.diet_price();
  v_digits text := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10);
  v_order public.orders%rowtype;
  v_label text;
begin
  if not public.diet_open() then raise exception 'Diet plans aren''t available right now. Please contact the gym.'; end if;
  if char_length(trim(coalesce(p_name, ''))) = 0 then raise exception 'Please enter your name.'; end if;
  if trim(coalesce(p_phone, '')) !~ '^[0-9+ \-]{10,15}$' then raise exception 'Please enter a valid mobile number.'; end if;
  if p_weight is null or p_weight < 25 or p_weight > 150 then raise exception 'Please choose your body weight.'; end if;
  if p_goal is null or p_goal < 1 or p_goal > 30 then raise exception 'Please choose how much weight you want to gain.'; end if;
  if p_diet not in ('veg', 'nonveg') then raise exception 'Please choose veg or non-veg.'; end if;
  if p_age is not null and (p_age < 12 or p_age > 80) then raise exception 'Age should be between 12 and 80.'; end if;
  if p_height is not null and (p_height < 100 or p_height > 230) then raise exception 'Height should be in centimetres (100–230).'; end if;
  if nullif(p_gender, '') is not null and p_gender not in ('male', 'female', 'other') then raise exception 'Please choose a gender.'; end if;

  -- Retrying from the same number replaces the earlier unpaid request.
  update public.orders o set status = 'cancelled'
  where o.kind = 'diet' and o.status = 'pending' and o.utr is null
    and right(regexp_replace(o.customer_phone, '\D', '', 'g'), 10) = v_digits;

  v_label := 'Weight gain diet plan (' || p_weight || ' → ' || (p_weight + p_goal) || ' kg, ' || case when p_diet = 'veg' then 'veg' else 'non-veg' end || ')';

  insert into public.orders (
    kind, items, customer_name, customer_phone, product_id, product_name, unit_price, quantity,
    subtotal, service_charge, total, payment_method
  )
  values (
    'diet', jsonb_build_array(jsonb_build_object('name', v_label, 'qty', 1, 'unit_price', v_price, 'amount', v_price)),
    left(trim(p_name), 60), trim(p_phone), null, v_label, v_price, 1,
    v_price, 0, v_price, 'upi'
  )
  returning * into v_order;

  insert into public.diet_requests (order_id, kind, name, phone, age, gender, height_cm, weight_kg, goal_kg, diet, notes, plan)
  values (
    v_order.id, 'starter', left(trim(p_name), 60), trim(p_phone), p_age, nullif(p_gender, ''), p_height, p_weight, p_goal, p_diet,
    nullif(left(trim(coalesce(p_notes, '')), 800), ''), public.build_diet_plan(p_name, p_weight, p_goal, p_diet)
  );

  return query select v_order.receipt_no, v_order.token;
end;
$$;
grant execute on function public.create_diet_request(text, text, integer, text, integer, integer, integer, text, text) to anon, authenticated;

-- ── After a paid plan: buy a custom plan with trainer contact ──────────────────
create or replace function public.create_diet_followup(p_token uuid, p_notes text)
returns table (receipt_no text, token uuid)
language plpgsql security definer set search_path = public as $$
declare
  v_price integer := public.diet_price();
  v_parent public.diet_requests%rowtype;
  v_order public.orders%rowtype;
  v_label text := 'Custom diet plan + trainer support';
begin
  if not public.diet_open() then raise exception 'Diet plans aren''t available right now. Please contact the gym.'; end if;
  if char_length(trim(coalesce(p_notes, ''))) < 5 then raise exception 'Tell the trainer what you need in your new plan.'; end if;

  select d.* into v_parent
  from public.diet_requests d join public.orders o on o.id = d.order_id
  where o.token = p_token and o.status = 'paid';
  if v_parent.id is null then raise exception 'You can ask for a custom plan once your current plan is paid.'; end if;

  -- One unpaid custom request at a time per plan.
  update public.orders o set status = 'cancelled'
  from public.diet_requests d
  where d.order_id = o.id and d.parent_id = v_parent.id and o.status = 'pending' and o.utr is null;

  insert into public.orders (
    kind, items, customer_name, customer_phone, product_id, product_name, unit_price, quantity,
    subtotal, service_charge, total, payment_method
  )
  values (
    'diet', jsonb_build_array(jsonb_build_object('name', v_label, 'qty', 1, 'unit_price', v_price, 'amount', v_price)),
    v_parent.name, v_parent.phone, null, v_label, v_price, 1,
    v_price, 0, v_price, 'upi'
  )
  returning * into v_order;

  insert into public.diet_requests (order_id, parent_id, kind, name, phone, age, gender, height_cm, weight_kg, goal_kg, diet, notes, plan)
  values (
    v_order.id, v_parent.id, 'custom', v_parent.name, v_parent.phone, v_parent.age, v_parent.gender, v_parent.height_cm,
    v_parent.weight_kg, v_parent.goal_kg, v_parent.diet, left(trim(p_notes), 800), ''
  );

  return query select v_order.receipt_no, v_order.token;
end;
$$;
grant execute on function public.create_diet_followup(uuid, text) to anon, authenticated;

-- ── Visitor reads their plan page (the plan itself only once paid) ─────────────
create or replace function public.get_diet(p_token uuid)
returns table (
  receipt_no text, status text, total integer, utr text, paid_at timestamptz, created_at timestamptz,
  kind text, name text, weight_kg integer, goal_kg integer, diet text, notes text,
  plan text, plan_updated_at timestamptz, followups jsonb
)
language sql stable security definer set search_path = public as $$
  select o.receipt_no, o.status, o.total, o.utr, o.paid_at, o.created_at,
         d.kind, d.name, d.weight_kg, d.goal_kg, d.diet, d.notes,
         case when o.status = 'paid' then d.plan end,
         case when o.status = 'paid' then d.plan_updated_at end,
         coalesce((
           select jsonb_agg(jsonb_build_object('token', fo.token, 'receipt_no', fo.receipt_no, 'status', fo.status, 'created_at', fo.created_at) order by fo.created_at desc)
           from public.diet_requests f join public.orders fo on fo.id = f.order_id
           where f.parent_id = d.id and fo.status <> 'cancelled'
         ), '[]'::jsonb)
  from public.orders o join public.diet_requests d on d.order_id = o.id
  where o.token = p_token;
$$;
grant execute on function public.get_diet(uuid) to anon, authenticated;

-- ── Starter templates (only added if missing; edit them in Admin → Diet plans) ──
insert into public.diet_templates (id, label, min_kg, max_kg, veg, nonveg) values
('w30', 'Under 45 kg', 25, 44,
$t$## Your targets
- Body weight now: {weight} kg → goal {target} kg (+{gain} kg)
- Calories: about {calories} kcal a day
- Protein: about {protein} g a day
- Water: {water} litres a day
- Expected time: about {weeks} weeks at 0.5 kg a week

## Early morning (6–7 AM)
- 1 glass warm water
- 5 soaked almonds + 2 walnuts + 4 soaked raisins
- 1 banana

## Breakfast (8–9 AM)
- 2 besan or paneer-stuffed parathas with 1 tsp ghee
- 1 bowl curd
- 1 glass full-cream milk

## Mid-morning (11 AM)
- Banana shake: 300 ml milk + 2 bananas + 1 tbsp peanut butter + 4 dates

## Lunch (1–2 PM)
- 1.5 bowls rice + 2 rotis
- 1 big bowl dal or rajma/chole
- 1 bowl sabzi + salad
- 1 bowl curd

## Evening (5 PM)
- 1 bowl roasted chana + peanuts (sattu drink on hot days)
- 1 glass milk or lassi

## Dinner (8–9 PM)
- 3 rotis with ghee
- 100 g paneer bhurji or soya chunks curry
- 1 bowl dal

## Before bed
- 1 glass warm milk with a pinch of haldi

## Tips
- Eat every 2.5–3 hours. Don't skip meals.
- Train with weights 3–4 days a week and sleep 7–8 hours.
- Weigh yourself once a week, same time, empty stomach.$t$,
$t$## Your targets
- Body weight now: {weight} kg → goal {target} kg (+{gain} kg)
- Calories: about {calories} kcal a day
- Protein: about {protein} g a day
- Water: {water} litres a day
- Expected time: about {weeks} weeks at 0.5 kg a week

## Early morning (6–7 AM)
- 1 glass warm water
- 5 soaked almonds + 2 walnuts + 4 soaked raisins
- 1 banana

## Breakfast (8–9 AM)
- 3 whole eggs (omelette or boiled) + 2 slices brown bread or 2 parathas
- 1 glass full-cream milk

## Mid-morning (11 AM)
- Banana shake: 300 ml milk + 2 bananas + 1 tbsp peanut butter + 4 dates

## Lunch (1–2 PM)
- 1.5 bowls rice + 2 rotis
- 120 g chicken or fish curry (or 1 bowl dal on veg days)
- 1 bowl sabzi + salad
- 1 bowl curd

## Evening (5 PM)
- 2 boiled eggs + 1 bowl roasted chana and peanuts

## Dinner (8–9 PM)
- 3 rotis with ghee
- 120 g chicken / 3-egg bhurji
- 1 bowl dal

## Before bed
- 1 glass warm milk with a pinch of haldi

## Tips
- Eat every 2.5–3 hours. Don't skip meals.
- Train with weights 3–4 days a week and sleep 7–8 hours.
- Weigh yourself once a week, same time, empty stomach.$t$),
('w45', '45–54 kg', 45, 54,
$t$## Your targets
- Body weight now: {weight} kg → goal {target} kg (+{gain} kg)
- Calories: about {calories} kcal a day
- Protein: about {protein} g a day
- Water: {water} litres a day
- Expected time: about {weeks} weeks at 0.5 kg a week

## Early morning (6–7 AM)
- 1 glass warm water
- 6 soaked almonds + 2 walnuts + 5 soaked raisins
- 1 banana

## Breakfast (8–9 AM)
- 2–3 paneer or aloo parathas with 1 tsp ghee, or 2 bowls poha with peanuts
- 1 bowl curd
- 1 glass full-cream milk

## Mid-morning (11 AM)
- Weight-gain shake: 350 ml milk + 2 bananas + 1 tbsp peanut butter + 2 tbsp oats + 4 dates

## Lunch (1–2 PM)
- 2 bowls rice + 2 rotis
- 1 big bowl dal or rajma/chole
- 1 bowl sabzi + salad
- 1 bowl curd

## Evening (5 PM)
- 1 bowl roasted chana + peanuts, or 1 glass sattu
- 1 fruit

## Dinner (8–9 PM)
- 3–4 rotis with ghee
- 150 g paneer or soya chunks curry
- 1 bowl dal

## Before bed
- 1 glass warm milk

## Tips
- Eat every 2.5–3 hours. Don't skip meals.
- Train with weights 4 days a week and sleep 7–8 hours.
- Weigh yourself once a week, same time, empty stomach.$t$,
$t$## Your targets
- Body weight now: {weight} kg → goal {target} kg (+{gain} kg)
- Calories: about {calories} kcal a day
- Protein: about {protein} g a day
- Water: {water} litres a day
- Expected time: about {weeks} weeks at 0.5 kg a week

## Early morning (6–7 AM)
- 1 glass warm water
- 6 soaked almonds + 2 walnuts + 5 soaked raisins
- 1 banana

## Breakfast (8–9 AM)
- 4 eggs (2 whole + 2 whites) with 2 parathas or 3 slices brown bread
- 1 glass full-cream milk

## Mid-morning (11 AM)
- Weight-gain shake: 350 ml milk + 2 bananas + 1 tbsp peanut butter + 2 tbsp oats + 4 dates

## Lunch (1–2 PM)
- 2 bowls rice + 2 rotis
- 150 g chicken or fish curry
- 1 bowl dal + salad
- 1 bowl curd

## Evening (5 PM)
- 2 boiled eggs + 1 bowl roasted chana and peanuts

## Dinner (8–9 PM)
- 3–4 rotis with ghee
- 150 g chicken / egg curry
- 1 bowl sabzi

## Before bed
- 1 glass warm milk

## Tips
- Eat every 2.5–3 hours. Don't skip meals.
- Train with weights 4 days a week and sleep 7–8 hours.
- Weigh yourself once a week, same time, empty stomach.$t$),
('w55', '55–64 kg', 55, 64,
$t$## Your targets
- Body weight now: {weight} kg → goal {target} kg (+{gain} kg)
- Calories: about {calories} kcal a day
- Protein: about {protein} g a day
- Water: {water} litres a day
- Expected time: about {weeks} weeks at 0.5 kg a week

## Early morning (6–7 AM)
- 1 glass warm water
- 8 soaked almonds + 3 walnuts + 6 soaked raisins
- 1 banana

## Breakfast (8–9 AM)
- 3 paneer parathas with ghee, or 1 big bowl oats cooked in milk with banana and nuts
- 1 bowl curd
- 1 glass full-cream milk

## Mid-morning (11 AM)
- Weight-gain shake: 400 ml milk + 2 bananas + 1.5 tbsp peanut butter + 3 tbsp oats + 5 dates

## Lunch (1–2 PM)
- 2 bowls rice + 3 rotis
- 1 big bowl dal or rajma/chole
- 100 g paneer or soya sabzi + salad
- 1 bowl curd

## Evening (5 PM)
- 1 glass sattu or lassi
- 1 bowl roasted chana + peanuts

## Dinner (8–9 PM)
- 4 rotis with ghee
- 150 g paneer / soya chunks curry
- 1 bowl dal

## Before bed
- 1 glass warm milk + 1 tbsp peanut butter on toast

## Tips
- Eat every 2.5–3 hours. Don't skip meals.
- Train with weights 4–5 days a week and sleep 7–8 hours.
- Weigh yourself once a week, same time, empty stomach.$t$,
$t$## Your targets
- Body weight now: {weight} kg → goal {target} kg (+{gain} kg)
- Calories: about {calories} kcal a day
- Protein: about {protein} g a day
- Water: {water} litres a day
- Expected time: about {weeks} weeks at 0.5 kg a week

## Early morning (6–7 AM)
- 1 glass warm water
- 8 soaked almonds + 3 walnuts + 6 soaked raisins
- 1 banana

## Breakfast (8–9 AM)
- 5 eggs (3 whole + 2 whites) with 2 parathas or 3 slices brown bread
- 1 glass full-cream milk

## Mid-morning (11 AM)
- Weight-gain shake: 400 ml milk + 2 bananas + 1.5 tbsp peanut butter + 3 tbsp oats + 5 dates

## Lunch (1–2 PM)
- 2 bowls rice + 3 rotis
- 180 g chicken or fish curry
- 1 bowl dal + salad
- 1 bowl curd

## Evening (5 PM)
- 3 boiled eggs + 1 bowl roasted chana and peanuts

## Dinner (8–9 PM)
- 4 rotis with ghee
- 180 g chicken / egg curry
- 1 bowl sabzi

## Before bed
- 1 glass warm milk + 1 tbsp peanut butter on toast

## Tips
- Eat every 2.5–3 hours. Don't skip meals.
- Train with weights 4–5 days a week and sleep 7–8 hours.
- Weigh yourself once a week, same time, empty stomach.$t$),
('w65', '65–74 kg', 65, 74,
$t$## Your targets
- Body weight now: {weight} kg → goal {target} kg (+{gain} kg)
- Calories: about {calories} kcal a day
- Protein: about {protein} g a day
- Water: {water} litres a day
- Expected time: about {weeks} weeks at 0.5 kg a week

## Early morning (6–7 AM)
- 1 glass warm water
- 10 soaked almonds + 3 walnuts
- 1 banana

## Breakfast (8–9 AM)
- 3 paneer parathas with ghee + 1 bowl curd, or 1 big bowl oats in milk with banana and nuts
- 1 glass full-cream milk

## Mid-morning (11 AM)
- Shake: 400 ml milk + 2 bananas + 2 tbsp peanut butter + 3 tbsp oats

## Lunch (1–2 PM)
- 2 bowls rice + 3 rotis
- 1 big bowl dal or rajma/chole
- 150 g paneer or soya sabzi + salad
- 1 bowl curd

## Evening (5 PM)
- 1 glass sattu + 1 bowl sprouts chaat

## Dinner (8–9 PM)
- 4 rotis with ghee
- 150 g paneer / tofu / soya chunks
- 1 bowl dal

## Before bed
- 1 glass warm milk

## Tips
- Eat every 3 hours. Don't skip meals.
- Train with weights 4–5 days a week and sleep 7–8 hours.
- Weigh yourself once a week, same time, empty stomach.$t$,
$t$## Your targets
- Body weight now: {weight} kg → goal {target} kg (+{gain} kg)
- Calories: about {calories} kcal a day
- Protein: about {protein} g a day
- Water: {water} litres a day
- Expected time: about {weeks} weeks at 0.5 kg a week

## Early morning (6–7 AM)
- 1 glass warm water
- 10 soaked almonds + 3 walnuts
- 1 banana

## Breakfast (8–9 AM)
- 6 eggs (3 whole + 3 whites) with 2 parathas or 4 slices brown bread
- 1 glass full-cream milk

## Mid-morning (11 AM)
- Shake: 400 ml milk + 2 bananas + 2 tbsp peanut butter + 3 tbsp oats

## Lunch (1–2 PM)
- 2 bowls rice + 3 rotis
- 200 g chicken or fish curry
- 1 bowl dal + salad
- 1 bowl curd

## Evening (5 PM)
- 3 boiled eggs + 1 bowl sprouts chaat

## Dinner (8–9 PM)
- 4 rotis with ghee
- 200 g chicken / egg curry
- 1 bowl sabzi

## Before bed
- 1 glass warm milk

## Tips
- Eat every 3 hours. Don't skip meals.
- Train with weights 4–5 days a week and sleep 7–8 hours.
- Weigh yourself once a week, same time, empty stomach.$t$),
('w75', '75 kg and above', 75, 150,
$t$## Your targets
- Body weight now: {weight} kg → goal {target} kg (+{gain} kg)
- Calories: about {calories} kcal a day
- Protein: about {protein} g a day
- Water: {water} litres a day
- Expected time: about {weeks} weeks at 0.5 kg a week

## Early morning (6–7 AM)
- 1 glass warm water
- 10 soaked almonds + 4 walnuts

## Breakfast (8–9 AM)
- 1 big bowl oats in milk with banana and nuts, or 3 paneer parathas with curd
- 1 glass milk

## Mid-morning (11 AM)
- Shake: 400 ml milk + 1 banana + 2 tbsp peanut butter + 3 tbsp oats

## Lunch (1–2 PM)
- 1.5 bowls rice + 3 rotis
- 1 big bowl dal or rajma/chole
- 200 g paneer or soya sabzi + big salad
- 1 bowl curd

## Evening (5 PM)
- 1 glass sattu + 1 bowl sprouts chaat

## Dinner (8–9 PM)
- 3–4 rotis
- 150 g paneer / tofu / soya chunks
- 1 bowl dal + sabzi

## Before bed
- 1 glass warm milk

## Tips
- Focus on muscle, not fat: keep fried food and sweets low.
- Train with weights 4–5 days a week and sleep 7–8 hours.
- Weigh yourself once a week, same time, empty stomach.$t$,
$t$## Your targets
- Body weight now: {weight} kg → goal {target} kg (+{gain} kg)
- Calories: about {calories} kcal a day
- Protein: about {protein} g a day
- Water: {water} litres a day
- Expected time: about {weeks} weeks at 0.5 kg a week

## Early morning (6–7 AM)
- 1 glass warm water
- 10 soaked almonds + 4 walnuts

## Breakfast (8–9 AM)
- 6 eggs (3 whole + 3 whites) with 1 bowl oats or 3 slices brown bread
- 1 glass milk

## Mid-morning (11 AM)
- Shake: 400 ml milk + 1 banana + 2 tbsp peanut butter + 3 tbsp oats

## Lunch (1–2 PM)
- 1.5 bowls rice + 3 rotis
- 220 g chicken or fish curry
- 1 bowl dal + big salad
- 1 bowl curd

## Evening (5 PM)
- 4 boiled egg whites + 1 bowl sprouts chaat

## Dinner (8–9 PM)
- 3–4 rotis
- 200 g grilled chicken / fish
- 1 bowl sabzi

## Before bed
- 1 glass warm milk

## Tips
- Focus on muscle, not fat: keep fried food and sweets low.
- Train with weights 4–5 days a week and sleep 7–8 hours.
- Weigh yourself once a week, same time, empty stomach.$t$)
on conflict (id) do nothing;
