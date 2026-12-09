# Coach separation (0078)

Each coach is a separate business. A coach sees only their own clients; a client sees only their own coach's things.

## How it works

- `public.coaches`: one row per business. Its `id` is the head coach's user id. `is_owner` marks the platform owner (Adam).
- `profiles.coach_id`: the business a person belongs to. Clients and coaches both have one.
- New sign-ups join the business named in their sign-up data (`coach_id`, sent by Add client), otherwise the owner's.
- On a fresh database, the first account made a coach starts the business automatically.

## Writing new rules

| Row belongs to | Rule |
| --- | --- |
| A client (`client_id`) | `client_id = auth.uid() or client_id = any ((select public.my_client_ids())::uuid[])` |
| A coach business (`coach_id`) | `public.is_coach_of(coach_id)` (column default `public.default_coach_id()`) |
| A file in a client's folder | `(storage.foldername(name))[1] = any ((select public.my_client_folders())::text[])` |
| Shared library (exercises, foods, help) | changes need `public.is_platform_admin()` |
| A function taking a client id | `if not public.is_my_client(client) then raise exception ...` |

Never use a bare `public.is_coach()` to grant access: it means "any coach in any business". 0078 ends with a check that fails if one is left; re-running 0078 repeats that check.

## Leak test

`supabase/tests/coach_separation_test.sql` makes two businesses with a client each, puts a row for each client in every table keyed by a client (57 today), plus files, vault, recipes, groups, tasks and settings, then checks that coach B can't read, change or delete any of coach A's, that clients can't see the other business, and that coach A still sees everything of their own. It rolls everything back at the end.

Run it on a test database only, never the live one:

```
psql "$TEST_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/coach_separation_test.sql
```

It prints `PASS: coach businesses are kept apart`, or stops with `FAIL:` and the tables that leak.

## Order

Run 0077 (if you have it) before 0078. If an older SQL file is ever run again after 0078, run 0078 again straight after it: older files re-create "any coach" rules.
