-- Jor v2: every visible piece of the site is editable from admin.
-- settings now holds any content key (page copy, images, contact details).
-- Adds gallery, testimonials and enquiries, and richer categories.

-- 1. settings: any key like "home.hero_title" (letters, digits, dot, underscore), value up to 3000 chars.
do $$
declare c text;
begin
  for c in select conname from pg_constraint where conrelid = 'public.settings'::regclass and contype = 'c' loop
    execute format('alter table public.settings drop constraint %I', c);
  end loop;
end $$;
alter table public.settings
  add constraint settings_key_format check (key ~ '^[a-z0-9_.]{1,60}$'),
  add constraint settings_value_len check (char_length(value) <= 3000);

-- Remove copy that earlier versions made up. The site shows neutral wording until the owner writes their own.
update public.settings set value = '' where key in ('tagline', 'rental_terms');

-- 2. categories: description, cover image, what a rental includes (one item per line)
alter table public.categories
  add column description text not null default '' check (char_length(description) <= 600),
  add column image text not null default '' check (image = '' or image ~ '^[a-f0-9]{32}\.(jpg|png|webp)$'),
  add column includes text not null default '' check (char_length(includes) <= 600);

-- 3. gallery
create table public.gallery_items (
  id bigint generated always as identity primary key,
  image text not null check (image ~ '^[a-f0-9]{32}\.(jpg|png|webp)$'),
  caption text not null default '' check (char_length(caption) <= 120),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- 4. testimonials (only genuine ones; the site hides the section while there are none)
create table public.testimonials (
  id bigint generated always as identity primary key,
  quote text not null check (char_length(btrim(quote)) between 1 and 600),
  author text not null check (char_length(btrim(author)) between 1 and 80),
  detail text not null default '' check (char_length(detail) <= 80),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- 5. enquiries from the Book and Contact forms
create table public.inquiries (
  id bigint generated always as identity primary key,
  kind text not null default 'booking' check (kind in ('booking', 'contact')),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  phone text not null check (phone ~ '^[0-9+() -]{7,20}$'),
  email text not null default '' check (email = '' or (char_length(email) <= 120 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  occasion text not null default '' check (char_length(occasion) <= 80),
  event_date date,
  event_end_date date,
  location text not null default '' check (char_length(location) <= 150),
  interest text not null default '' check (char_length(interest) <= 200),
  budget text not null default '' check (char_length(budget) <= 60),
  message text not null default '' check (char_length(message) <= 1500),
  status text not null default 'new' check (status in ('new', 'contacted', 'confirmed', 'closed')),
  created_at timestamptz not null default now()
);
create index inquiries_created_idx on public.inquiries (created_at desc);

-- Flood guard: refuse new enquiries if 60 arrived in the last 10 minutes.
create function public.inquiries_flood_guard() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (select count(*) from public.inquiries where created_at > now() - interval '10 minutes') >= 60 then
    raise exception 'Too many enquiries right now' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.inquiries_flood_guard() from public, anon, authenticated;
create trigger inquiries_flood before insert on public.inquiries
  for each row execute function public.inquiries_flood_guard();

alter table public.gallery_items enable row level security;
alter table public.testimonials  enable row level security;
alter table public.inquiries     enable row level security;

create policy "anyone reads gallery" on public.gallery_items for select to anon, authenticated using (true);
create policy "admin adds gallery"   on public.gallery_items for insert to authenticated with check ((select public.is_admin()));
create policy "admin edits gallery"  on public.gallery_items for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin deletes gallery" on public.gallery_items for delete to authenticated using ((select public.is_admin()));

create policy "anyone reads testimonials" on public.testimonials for select to anon, authenticated using (true);
create policy "admin adds testimonials"   on public.testimonials for insert to authenticated with check ((select public.is_admin()));
create policy "admin edits testimonials"  on public.testimonials for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin deletes testimonials" on public.testimonials for delete to authenticated using ((select public.is_admin()));

-- Visitors can send an enquiry but never read one back.
create policy "visitors send enquiries" on public.inquiries for insert to anon, authenticated with check (status = 'new');
create policy "admin reads enquiries"   on public.inquiries for select to authenticated using ((select public.is_admin()));
create policy "admin updates enquiries" on public.inquiries for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin deletes enquiries" on public.inquiries for delete to authenticated using ((select public.is_admin()));

revoke all on public.gallery_items, public.testimonials, public.inquiries from anon, authenticated;
grant select on public.gallery_items, public.testimonials to anon, authenticated;
grant insert, update, delete on public.gallery_items, public.testimonials to authenticated;
grant insert on public.inquiries to anon, authenticated;
grant select, delete on public.inquiries to authenticated;
grant update (status) on public.inquiries to authenticated;
grant usage, select on all sequences in schema public to authenticated;
