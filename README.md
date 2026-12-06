# JOR, Jewellery On Rent

Multi-page catalogue and enquiry website for JOR, Barabanki, Uttar Pradesh. Everything a visitor sees is editable from `/admin`.

## How it is built
- `src/pages/*.html` and `src/partials/*` are assembled by `node build.js` into `dist/` (Vercel runs this on every deploy). Static HTML, no framework.
- `public/` holds assets: CSS, scripts, Locomotive Scroll v5 (smooth scroll and parallax), supabase-js (vendored), fonts come from Google Fonts.
- `public/js/content-schema.js` is the list of every editable text and photo. The build writes each default into the page, the site swaps in what the owner saved, and the admin panel builds its forms from the same list. To make something new editable, add a line there and mark the element with `data-c="key"` or `data-img="key"`.
- Data: Supabase (Postgres with row-level security, Auth, Storage). Migrations are in `supabase/migrations/`.
- `api/ping.js` runs daily (Vercel cron) so the free Supabase project does not pause.

## Pages
Home `/`, About `/about`, Collections `/collections` (and `?c=<id>`), Piece `/piece?id=<id>`, Lookbook `/lookbook`, Gallery `/gallery`, Contact `/contact`, Book `/book`, Admin `/admin`.

## Admin
Tabs: Enquiries, Products, Collections, Gallery, Client words, Website text and photos, Password.
Add an admin: create the user in Supabase Auth, then `insert into public.admins (email) values ('owner@example.com');` (lowercase). Keep public sign-ups off.

The values in `public/js/config.js` (project URL and publishable key) are safe to publish. Database policies decide what anyone can do.

This project is separate from every other project: its own repo, Vercel project and Supabase project.
