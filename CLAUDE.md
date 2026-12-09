# Notes for Claude

- UK English in all client-facing text. Warm, plain, not Americanised. No em dashes in UI copy.
- Coach is Adam (solo coach, max 50 clients). Clients are men and women, competitive and not. Sign-up asks female or male. Cycle tracking is offered to female clients only, and is opt-in (Adam, 26 Nov 2026). Other sex-specific bits (posing, measurements) stay per-client options, not assumed from sex.
- Client-facing text uses the constants in src/lib/brand.ts (COACH_NAME, HE/HIM/HIS, BRAND_NAME, ACCENT...) rather than writing "Adam", "he" or "Impact", so a copy of the app for another coach reads right (docs/trial-copy.md).
- Every text input must be at least 16px on touch screens (iPhone Safari zoom bug). globals.css handles this; don't override it.
- Intensifiers sit beside their set (side panel), never as rows underneath.
- Peak week, water and sodium are coach-set only. AI features must never suggest water or sodium changes.
- Every new table needs row level security: client sees own rows, coach (public.is_coach()) sees all.
- Run `npm run typecheck` and `npm run build` before pushing.
- Coach help articles live in src/lib/coach-help.ts (shown at /coach/help), written for any coach: no coach or business names. Each lists the files it describes (covers) and a checked date. If your change touches a covered file, or adds or changes something a coach does, update or add the article in the same PR and set checked to today. Run `npm run help:check` before pushing. Client help articles are in src/lib/help.ts; keep those true too.
