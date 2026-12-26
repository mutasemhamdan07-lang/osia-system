-- 24) الموردون: مطابع وكل من تأخذ منه الأكاديمية منتجات أو خدمات (للإدارة فقط)
create table if not exists public.suppliers (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  category     text not null default 'other',
  contact_name text,
  phone        text,
  phone2       text,
  email        text,
  city         text,
  address      text,
  services     text,
  price_notes  text,
  payment_terms text,
  rating       int check (rating between 1 and 5),
  notes        text,
  active       boolean not null default true,
  created_by   uuid references public.profiles(id) default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
-- سجل التعامل مع المورد (طلبية، عرض سعر، دفعة...)
create table if not exists public.supplier_orders (
  id           uuid primary key default gen_random_uuid(),
  supplier_id  uuid not null references public.suppliers(id) on delete cascade,
  order_date   date not null default current_date,
  description  text not null,
  amount_jod   numeric(12,2),
  status       text not null default 'ordered' check (status in ('quote','ordered','received','paid')),
  notes        text,
  created_by   uuid references public.profiles(id) default auth.uid(),
  created_at   timestamptz not null default now()
);
create index if not exists supplier_orders_sup on public.supplier_orders(supplier_id, order_date desc);

alter table public.suppliers enable row level security;
alter table public.supplier_orders enable row level security;
drop policy if exists p_sup_admin on public.suppliers;
create policy p_sup_admin on public.suppliers for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists p_supo_admin on public.supplier_orders;
create policy p_supo_admin on public.supplier_orders for all using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.suppliers, public.supplier_orders to authenticated;
select 'ok' as result;
