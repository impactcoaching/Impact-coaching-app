-- 0084: let the app's server (the service key) read and write the newer coach tables.
--
-- Coach sign-up, Billing and the Stripe webhook use the service key on public.coaches. Supabase only gives the
-- service key access to tables made in the SQL editor if the project's "expose new tables" default is on, so on
-- some projects coach sign-up failed with "Couldn't set up your business". This grants it directly.
--
-- Run on BOTH databases. Safe to run more than once. Changes nothing for coaches or clients (the service key
-- is only ever used on the server).

grant select, insert, update, delete on public.coaches to service_role;
grant select, insert, update, delete on public.announcements to service_role;
grant select, insert, update, delete on public.admin_audit to service_role;
grant select, insert, update, delete on public.platform_settings to service_role;
grant usage, select on all sequences in schema public to service_role;
