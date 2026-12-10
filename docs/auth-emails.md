# Sign-up and password emails

Supabase sends two emails for the app: **Confirm signup** and **Reset password**. Both go through Resend (custom SMTP), from `hello@impactcoachingapp.com`, and use the branded templates in `supabase/email-templates/`.

## Sender

One sender for the whole platform (Supabase allows only one): name `Impact Coaching App`, address `hello@impactcoachingapp.com`. The email itself shows the coach's business name and colour, taken from the person's sign-up (`brand`, `accent`, `first_name` in user metadata, set in `src/app/actions/auth.ts` and `coach-signup.ts`). People who signed up before these fields existed see "Impact Coaching".

A different sender name per coach would need a Supabase "Send email" hook that sends through `src/lib/email.ts`. Not built.

## Links

The links are `{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=...`. `RedirectTo` is the address the person signed up on (e.g. `https://ertraining.impactcoachingapp.com/auth/callback?next=/welcome`), so they come back to their coach's web address and stay signed in there. `/auth/callback` handles both these links and Supabase's default `code` links.

Every address must be on Supabase **Authentication > URL Configuration > Redirect URLs**, or Supabase swaps in the Site URL and the link breaks:

- `https://impactcoachingapp.com/**`
- `https://*.impactcoachingapp.com/**`
- a coach's own domain, if they have one

## Set up (Supabase dashboard)

1. **Authentication > Emails > SMTP Settings**: Enable custom SMTP. Sender email `hello@impactcoachingapp.com`, sender name `Impact Coaching App`, host `smtp.resend.com`, port `465`, username `resend`, password = a Resend API key (Sending access). Minimum interval between emails: leave as is.
2. **Authentication > Emails > Templates**:
   - Confirm signup: subject `Confirm your email{{ if .Data.brand }} for {{ .Data.brand }}{{ end }}`, body = `confirm-signup.html`.
   - Reset password: subject `Reset your password{{ if .Data.brand }} for {{ .Data.brand }}{{ end }}`, body = `reset-password.html`.
   Or, without a computer: save a short-lived Supabase access token as the GitHub secret `SUPABASE_ACCESS_TOKEN`, then run the **Set Supabase email templates** action (`.github/workflows/auth-email-templates.yml`). It sets both subjects and bodies from these files. Delete the token afterwards.
3. **Authentication > Rate Limits**: once custom SMTP is on, raise "emails sent per hour" from 2 to about 30.

## Resend domain

In Resend, add domain `impactcoachingapp.com` (region Ireland, eu-west-1). Add its records in Porkbun DNS exactly as shown: a TXT `resend._domainkey` (DKIM), and an MX + TXT (SPF) on the `send` subdomain. These don't touch the Neo MX records on the main domain. Optional: TXT `_dmarc` = `v=DMARC1; p=none;`.

The same API key in Vercel as `RESEND_API_KEY` turns on the app's own emails (reminders, support), which already send per coach.
