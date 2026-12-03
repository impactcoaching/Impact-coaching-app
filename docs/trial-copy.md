# Setting up a copy of the app for another coach

A separate copy runs from this same code, with its own website and its own database. The other coach and their clients can never see Adam's clients, and Adam's app doesn't change at all. Cost: NZ$0 on a free Supabase organisation, or about NZ$17 a month as a project in your Pro one. Vercel is free.

Takes about 30 minutes. You'll need the other coach's name, email address and (optionally) a colour.

## 1. Database (Supabase, free)

1. Sign in at [supabase.com](https://supabase.com). Either use your own organisation (about NZ$17 a month extra, with backups) or make a **New organisation** on the **Free** plan (NZ$0, pauses after a week unused).
2. In that new organisation, **New project**. Give it a name, make a strong database password (save it somewhere), and pick the region nearest the coach's clients: **Oceania (Sydney)** for NZ or Australia, **West EU (London)** for the UK. If it asks about compute size, leave it on the smallest.
3. When it's ready, open **SQL Editor**, then **New query**. Paste the whole of `part-01-of-04.sql`, press **Run**, and wait for "Part 1 of 4 done". Then do part 2, 3 and 4 the same way, in order. If it asks you to confirm a "destructive operation" on part 4, say yes: it only clears your templates out of the copy.
4. **Authentication > URL Configuration**: set **Site URL** to the copy's web address from step 2.2 below (for example `https://sam-coaching.vercel.app`), and add the same address followed by `/**` under **Redirect URLs**.
5. **Authentication > Emails > Templates**, change the two links so they work in any email app:
   - **Confirm signup**: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/welcome`
   - **Reset password**: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/account/password`
6. **Project Settings > API Keys**: keep this tab open. You need the **Project URL**, the **anon public** (or Publishable) key, and the **service_role** (secret) key.

## 2. Website (Vercel, free)

1. In Vercel, **Add New > Project**, and import **impact-coaching-app** again (the same repository as your app).
2. Name the project after the coach, for example `sam-coaching`. Its web address will be `https://sam-coaching.vercel.app`.
3. Before pressing Deploy, open **Environment Variables** and add these (swap in the coach's details):

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL from 1.6 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon public key from 1.6 |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role key from 1.6 |
| `NEXT_PUBLIC_SITE_URL` | `https://sam-coaching.vercel.app` |
| `NEXT_PUBLIC_BRAND_NAME` | `Sam Taylor Coaching` |
| `NEXT_PUBLIC_COACH_NAME` | `Sam` |
| `NEXT_PUBLIC_COACH_FULL_NAME` | `Sam Taylor` |
| `NEXT_PUBLIC_COACH_PRONOUN` | `he` or `she` |
| `NEXT_PUBLIC_CONTACT_EMAIL` | the coach's email |

   Also add `NEXT_PUBLIC_DATA_REGION` = `sydney` if the database is in Sydney (the privacy page says where data is kept).

   Optional: `NEXT_PUBLIC_ACCENT` (a colour like `#4f9dff`; plain blue if left out), `NEXT_PUBLIC_WORDMARK` (the word top left; the first word of the business name if left out), `NEXT_PUBLIC_COACH_COUNTRY` (New Zealand if left out).

   Leave out Resend and Anthropic, and `STRIPE_PRICE_SELF_GUIDED`. Self-guided, the free trial, reminder emails and the AI helpers stay off in the copy.

   Card payments for the coach's own packages (optional, see "Taking payments" below): `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `SUPABASE_SERVICE_ROLE_KEY`, plus `NEXT_PUBLIC_CURRENCY` (`nzd`, `aud`, `gbp`, `usd`, `eur` or `cad`; pounds if left out).
4. Press **Deploy**.
5. **Settings > Functions > Function Region**: pick the same city as the database (Sydney, `syd1`, or London, `lhr1`), save, then **Deployments > ... > Redeploy**. Keeping the app server next to the database keeps it quick.

## 3. Make them the coach

1. The coach goes to the copy's address, taps **I'm new here** and creates an account. They can stop when the questions start.
2. In the copy's Supabase **SQL Editor**, run (with their email):

```sql
update public.profiles set role = 'coach', status = 'active'
where id = (select id from auth.users where email = 'THEIR EMAIL');
```

3. They sign out and back in, and land on the coach side. To add their client: **Clients > Add client**, then send the link it gives them.

## Taking payments (optional)

The coach can sell their own packages in the app (Payments), paid by card into **their own** Stripe account. You never handle their money.

1. The coach makes a Stripe account and gives you (or adds in Vercel themselves) the **secret key** from Developers > API keys. Start with a test key (`sk_test_...`).
2. In their Stripe: **Developers > Webhooks > Add destination**, URL `https://THEIR-COPY-ADDRESS/api/stripe/webhook`, events `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`. Copy its signing secret (`whsec_...`).
3. In the copy's Vercel: add `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `SUPABASE_SERVICE_ROLE_KEY` (Supabase > Project Settings > API keys, the secret one) and `NEXT_PUBLIC_CURRENCY`, then redeploy. Mark the two Stripe keys and the service key Sensitive; never the `NEXT_PUBLIC_` ones.
4. In their Stripe: **Settings > Billing > Customer portal**: turn on "update payment method", "cancel subscriptions" and "invoice history", so clients can manage their card from the app.
5. The coach adds packages on **Payments**, then on a client's Overview sets the package and "Card, in the app". The client sees "Your coaching package is ready to pay".

A client whose payment fails gets 7 days, then their plan pauses (Home, Payments and Help stay open) until it's paid. Clients not set up for payments are never paused.

## Good to know

- **Updates**: anything merged into the app goes live on both sites automatically. When an update needs SQL, it has to be run on both databases.
- **What's in the copy**: the exercise library, how-to guides and warm-ups. Not your templates, so the coach writes their client's plan.
- **Free limits**: plenty for one client. Supabase pauses a free project after a week with no use (one click to restore). Files (photos and set videos) are capped at 1 GB.
- **Client data**: the coach is responsible for their client's data, and their name and email are on the copy's privacy page. You host it and could see it in Supabase, so agree that in writing with them (a short note is fine) before a real client joins. Ask them to read the privacy page.
- **Ending the trial**: give the client a copy of their data if they want it, then delete the Supabase project (**Project Settings > General > Delete project**) and the Vercel project (**Settings > Advanced > Delete**). Everything goes with them.
- **Rebuilding the SQL parts** after new migrations: `node scripts/build-copy-setup.mjs` writes them to `copy-setup/`.
