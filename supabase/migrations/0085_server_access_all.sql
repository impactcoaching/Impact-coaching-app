-- 0085: let the app's server (the service key) read and write every table, not just the newer coach ones.
--
-- On this project the service key had no table rights at all, even on older tables like profiles, so coach
-- sign-up failed at "profile update: permission denied for table profiles". The same gap would break the
-- Stripe webhook, Add client, coach enquiries, self-guided syncing and the admin screen.
--
-- The service key is only ever used on the server and already skips row level security, so this changes
-- nothing for coaches or clients. Run on BOTH databases, after 0084. Safe to run more than once.
-- Re-run it after any future SQL that adds a table if sign-up or the webhook ever says "permission denied"
-- (the default rights below should cover new tables, but only those made by the same user that runs this).

grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
