# Jor

Catalogue website for Jor (Jewellery On Rent), with an admin panel.

- **Site**: static files in `public/`, served by Vercel (no build step).
- **Data**: Supabase (Postgres with row-level security, Auth, Storage). Schema in `supabase/migrations/`.
- **Admin**: `/admin`. Log in with a Supabase Auth user whose email is listed in `public.admins`.
- **Keep-alive**: `api/ping.js` runs daily from a Vercel cron so the free Supabase project does not pause.

The values in `public/js/config.js` (project URL and publishable key) are safe to publish.
What anyone can do is decided by the database policies, not by the key.

## Add an admin

1. Supabase dashboard, Authentication, Users, add the user with email and password.
2. `insert into public.admins (email) values ('owner@example.com');` (lowercase).
3. Turn off public sign-ups in Authentication settings.

This project is separate from every other project: its own repo, Vercel project and Supabase project.
