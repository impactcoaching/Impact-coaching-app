# Impact Coaching app

The client and coach app for Impact Coaching. Web app first (works on phones and laptops), App Store later.

Built with Next.js, TypeScript and Supabase (database, sign-in and file storage).

## Build stages

1. **Foundations** (this stage): design system, sign-in, client sign-up form with health screening and consent, coach and client app shells, client list and sign-up review for the coach.
2. Training: programme builder with intensifiers beside the set, workout tracker, set videos, cardio.
3. Nutrition: targets incl. sodium, meal plans, food search and logging, eating out.
4. Check-ins, messages and progress photos, incl. video replies.
5. Peak week, AI drafting, intro reel, security check.

## Setting it up

1. Create a free project at [supabase.com](https://supabase.com). Pick the **London (eu-west-2)** region so UK client data stays in the UK.
2. In Supabase, open **SQL Editor** and run each file in `supabase/migrations/` in order.
3. Copy `.env.example` to `.env.local` and fill in the values from Supabase **Project Settings > API**.
4. `npm install`, then `npm run dev`, and open http://localhost:3000.

### Email templates

So email links work in any browser (including the Gmail and Mail apps), in Supabase go to **Authentication > Emails > Templates** and change the links:

- **Confirm signup**: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/welcome`
- **Reset password**: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/account/password`

### Make yourself the coach

Sign up through `/join` like a client would. Then, in the Supabase SQL Editor, run:

```sql
update public.profiles set role = 'coach', status = 'active'
where id = (select id from auth.users where email = 'YOUR EMAIL');
```

## A copy for another coach

The same code can run as a separate app for another coach, with its own database, name and colours. See [docs/trial-copy.md](docs/trial-copy.md). The server region is set in each Vercel project (Settings > Functions), not in vercel.json, so each copy can sit next to its own database. Adam's is London (lhr1). Coach name, business name, colours and contact email live in `src/lib/brand.ts`; use those constants in new client-facing text instead of writing "Adam" or "Impact".

## Privacy and security

- Every table has row level security: clients only ever see their own rows; the coach sees everyone's.
- Clients can't change their own role or status (a database trigger blocks it).
- Consent is stored as a history (one row per consent given or withdrawn), never edited.
- Health screening answers that need a follow-up are flagged on the coach's client page.
- Never commit `.env.local` or any Supabase service key.
- `SUPABASE_SERVICE_ROLE_KEY` (Vercel, server only) skips row level security. It's used for three jobs (`src/lib/supabase/admin.ts`): the coach adding a client (Clients > Add client) and that client setting their password from the invite link, the Stripe webhook, and applying a self-guided review. Invite links work once, for 7 days; only a hash of the link is stored.
- Card details never touch the app: self-guided clients pay on Stripe's own checkout page. The webhook checks Stripe's signature on every message before saving anything.

## Self-guided and Stripe

Self-guided clients get Adam's templates automatically, pay £29 a month by card, and their calories, steps and cardio follow the rules in `src/lib/self-guided.ts` every 2 weeks. They can also build their own workouts and meal days. To switch it on:

1. Run `supabase/migrations/0039_self_guided.sql`, then `0040_own_plans.sql`, in the Supabase SQL Editor.
2. In Stripe: create a product "Impact Self-guided" with a £29 GBP monthly recurring price. Copy its price id.
3. In Stripe, Settings > Billing > Customer portal: turn on "Cancel subscriptions" and "Update payment methods", and save.
4. In Stripe, Developers > Webhooks: add an endpoint `https://impactcoachingapp.com/api/stripe/webhook` with the events `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid` and `invoice.payment_failed`. Copy its signing secret.
5. In Vercel, add `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_PRICE_SELF_GUIDED` and `STRIPE_WEBHOOK_SECRET` (Production), then redeploy.

Test first with Stripe's test mode keys and the card 4242 4242 4242 4242. Checkout takes promotion codes made in Stripe.

## Checks

```
npm run typecheck
npm run build
```
