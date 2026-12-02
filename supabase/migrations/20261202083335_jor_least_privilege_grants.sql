revoke all on public.categories, public.products, public.settings, public.admins from anon, authenticated;
revoke all on all sequences in schema public from anon;

grant select on public.categories, public.products, public.settings to anon, authenticated;
grant insert, update, delete on public.categories, public.products to authenticated;
grant insert, update on public.settings to authenticated;
-- public.admins: no access for API roles. Only the is_admin() function (security definer) reads it.
