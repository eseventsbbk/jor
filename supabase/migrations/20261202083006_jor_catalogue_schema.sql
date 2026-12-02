-- Jor: jewellery rental catalogue. Public can read; only emails listed in public.admins can write.

create table public.categories (
  id bigint generated always as identity primary key,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create unique index categories_name_key on public.categories (lower(name));

create table public.products (
  id bigint generated always as identity primary key,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  category_id bigint not null references public.categories (id) on delete restrict,
  description text not null default '' check (char_length(description) <= 2000),
  rent_price integer check (rent_price is null or rent_price between 0 and 10000000),
  price_note text not null default 'per day' check (char_length(price_note) <= 40),
  deposit integer check (deposit is null or deposit between 0 and 10000000),
  material text not null default '' check (char_length(material) <= 120),
  occasion text not null default '' check (char_length(occasion) <= 120),
  available boolean not null default true,
  featured boolean not null default false,
  images text[] not null default '{}'
    check (cardinality(images) <= 8
      and array_to_string(images, ',') ~ '^([a-f0-9]{32}\.(jpg|png|webp))?(,[a-f0-9]{32}\.(jpg|png|webp))*$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index products_category_id_idx on public.products (category_id);
create index products_listing_idx on public.products (featured desc, created_at desc);

create table public.settings (
  key text primary key check (key in
    ('business_name','tagline','whatsapp','phone','address','hours','instagram','rental_terms')),
  value text not null default '' check (char_length(value) <= case key
    when 'business_name' then 60 when 'tagline' then 200 when 'whatsapp' then 20
    when 'phone' then 30 when 'address' then 300 when 'hours' then 120
    when 'instagram' then 40 else 1500 end)
);

-- Who may edit. No policies on purpose: nobody can read or change it through the API.
create table public.admins (
  email text primary key check (email = lower(email))
);

create function public.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.admins a
    where a.email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = ''
as $$ begin new.updated_at = now(); return new; end $$;
create trigger products_touch_updated_at before update on public.products
  for each row execute function public.touch_updated_at();

alter table public.categories enable row level security;
alter table public.products   enable row level security;
alter table public.settings   enable row level security;
alter table public.admins     enable row level security;

create policy "anyone reads categories" on public.categories for select to anon, authenticated using (true);
create policy "admin adds categories"   on public.categories for insert to authenticated with check ((select public.is_admin()));
create policy "admin edits categories"  on public.categories for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin deletes categories" on public.categories for delete to authenticated using ((select public.is_admin()));

create policy "anyone reads products" on public.products for select to anon, authenticated using (true);
create policy "admin adds products"   on public.products for insert to authenticated with check ((select public.is_admin()));
create policy "admin edits products"  on public.products for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin deletes products" on public.products for delete to authenticated using ((select public.is_admin()));

create policy "anyone reads settings" on public.settings for select to anon, authenticated using (true);
create policy "admin adds settings"   on public.settings for insert to authenticated with check ((select public.is_admin()));
create policy "admin edits settings"  on public.settings for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

grant select on public.categories, public.products, public.settings to anon, authenticated;
grant insert, update, delete on public.categories, public.products to authenticated;
grant insert, update on public.settings to authenticated;
grant usage, select on all sequences in schema public to authenticated;

insert into public.settings (key, value) values
  ('business_name', 'Jor'),
  ('tagline', 'Wedding and festival jewellery on rent, by the day.'),
  ('whatsapp', ''),
  ('phone', ''),
  ('address', ''),
  ('hours', ''),
  ('instagram', ''),
  ('rental_terms', 'Rent is charged per day. A refundable deposit is taken when you collect the jewellery and returned once it is back in the same condition. Please return it on the agreed date.');

-- Photos: public to view, admin-only to add or remove.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('jor-photos', 'jor-photos', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy "admin uploads photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'jor-photos' and (select public.is_admin()));
create policy "admin replaces photos" on storage.objects for update to authenticated
  using (bucket_id = 'jor-photos' and (select public.is_admin()))
  with check (bucket_id = 'jor-photos' and (select public.is_admin()));
create policy "admin deletes photos" on storage.objects for delete to authenticated
  using (bucket_id = 'jor-photos' and (select public.is_admin()));
