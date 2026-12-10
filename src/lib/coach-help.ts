// Coach help (Adam, 9 Dec 2026 NZ): short how-to articles for coaches, shown at /coach/help.
// Written for any coach on the platform, so no coach or business names in here.
//
// KEEPING THEM TRUE
// Each article lists the files it describes (covers) and the date someone last checked it
// against the app (checked). `npm run help:check` flags any article whose files changed after
// that date. When a change touches a covered file: update the article, then set checked to today.
//
// No imports, so scripts/help-check.mjs can load this file directly.
// {SITE} in any text is swapped for the app's web address when shown.

export type CoachHelpCategory = "start" | "clients" | "training" | "food" | "checkins" | "money" | "extras";

export type CoachArticle = {
  slug: string;
  title: string;
  category: CoachHelpCategory;
  /** Extra words people might search with. */
  keywords: string;
  /** One or two short lines: what it is and why you'd use it. */
  intro: string[];
  /** Numbered steps, one action each. */
  steps?: string[];
  /** Short extras worth knowing. */
  tips?: string[];
  /** Where to go to do it. */
  link?: { href: string; label: string };
  /** Only on the original app (free trials, self-guided). Hidden for other coaches. */
  originalOnly?: boolean;
  /** Only for coaches who pay for the app (their own business), hidden on the original app. */
  paidOnly?: boolean;
  /** Files this article describes, from the repo root. */
  covers: string[];
  /** YYYY-MM-DD the article was last checked against those files. */
  checked: string;
};

export const COACH_CATEGORIES: { key: CoachHelpCategory; label: string }[] = [
  { key: "start", label: "Getting started" },
  { key: "clients", label: "Your clients" },
  { key: "training", label: "Training" },
  { key: "food", label: "Nutrition" },
  { key: "checkins", label: "Check-ins and messages" },
  { key: "money", label: "Payments" },
  { key: "extras", label: "Tasks, Vault and more" },
];

export const COACH_ARTICLES: CoachArticle[] = [
  {
    slug: "import-programme",
    title: "Bring a programme over from another app",
    category: "training",
    keywords: "import move switch transfer kahunas hubfit trainerize truecoach everfit sheets excel pdf screenshot copy programme template",
    intro: ["Turn a programme from your old app, a PDF, screenshots or a spreadsheet into a template. Nothing to type out again."],
    steps: [
      "Go to Library, Programmes and tap Import a programme.",
      "Add PDFs or screenshots of one programme, or paste the text. A CSV works too.",
      "Tap Read it and wait up to a minute or two.",
      "Check each exercise: tap Yes on a best guess, Pick another, or Add to my library.",
      "Tap Save as template. Change sets, reps and days there, or copy it onto a client.",
    ],
    tips: [
      "Most apps have no export button. Print each programme to PDF or screenshot it. Where do I find my programmes? on the import page lists how for each app.",
      "Take client names off first. Files are deleted as soon as they've been read.",
      "Fixing one exercise fixes the same name on every day.",
      "There's a monthly limit on imports, shown on the page. Get in touch if you need more.",
    ],
    link: { href: "/coach/library/programmes/import", label: "Import a programme" },
    covers: ["src/app/coach/library/programmes/import/page.tsx", "src/app/coach/library/programmes/import/ImportProgramme.tsx", "src/app/coach/library/ImportStart.tsx", "src/app/actions/plan-import.ts", "src/lib/plan-import.ts"],
    checked: "2026-12-10",
  },
  {
    slug: "import-meal-plan",
    title: "Bring a meal plan over from another app",
    category: "food",
    keywords: "import move switch transfer kahunas hubfit trainerize everfit sheets excel pdf screenshot copy meal plan nutrition template foods macros options",
    intro: ["Turn a meal plan from your old app, a PDF, screenshots or a spreadsheet into a nutrition template. Foods and amounts come over, and so do the plan's own macros."],
    steps: [
      "Go to Library, Nutrition plans and tap Import a meal plan.",
      "Add PDFs or screenshots of one meal plan, or paste the text. A CSV works too.",
      "Tap Read it and wait up to a minute or two.",
      "Check each food. Foods with macros in your plan come over as they are. Tap Yes on a best guess, or Pick a food.",
      "Check any amount marked as worked out, like eggs or slices, and change the grams if needed.",
      "If the plan has several days with the same meals, choose one plan with options per meal, or separate days.",
      "Tap Save as template. Change foods and targets there, or copy it onto a client.",
    ],
    tips: [
      "Plans that show grams and macros for each food come over best.",
      "Foods that aren't in your library are added to it from your plan's numbers, so you can use them again.",
      "Up to 5 days with the same meals can become one plan where the client picks an option each day. Targets are the average day.",
      "Water and sodium are never brought over. Set them yourself.",
      "Take client names off first. Files are deleted as soon as they've been read.",
    ],
    link: { href: "/coach/library/nutrition/import", label: "Import a meal plan" },
    covers: ["src/app/coach/library/nutrition/import/page.tsx", "src/app/coach/library/nutrition/import/ImportMealPlan.tsx", "src/lib/meal-import.ts"],
    checked: "2026-12-10",
  },
  {
    slug: "auto-progression",
    title: "Auto progression: weights that move on by themselves",
    category: "training",
    keywords: "progression periodisation periodization percentage 1rm max block deload re-test retest top-up double progression strength weights each week linear",
    intro: ["Set it on any exercise and the client sees the weight to lift each session. It moves on by itself from what they log."],
    steps: [
      "Open a client's Training and tap + Progression beside the exercise.",
      "Pick % of max for a block of weeks with a deload and re-test, or Top-up to add weight when every set hits the top of the range.",
      "For % of max, type their max or tap Use to estimate it from their best recent set. Tap any week's kg to type your own.",
      "Tap Done, then Save.",
    ],
    tips: [
      "% of max sets that week's sets and reps for them. Reps missed can repeat the week or carry on.",
      "The re-test is a heavy 3 with about 1 rep left, not a true max. The new max sets the next block.",
      "Top-up drops 5% after two sessions under the bottom of the range. A lift stuck for 3 sessions gets a Stuck chip in the builder.",
      "Only sessions logged after you switch it on count. Start again resets it.",
      "Works on fixed and range reps, not timed or as many as possible.",
    ],
    covers: ["src/app/coach/clients/[id]/training/ProgressionPanel.tsx", "src/lib/progression.ts"],
    checked: "2026-12-10",
  },
  {
    slug: "exercise-demos",
    title: "Exercise demos",
    category: "training",
    keywords: "demo video stock workoutx youtube film upload form technique match clip",
    intro: ["Every exercise can show clients a short demo. Your own video plays first, then a stock clip, then a link."],
    steps: [
      "Go to Library, Exercises.",
      "Tap Match stock demos to find a stock clip for your own exercises that don't have one.",
      "Tap Review matches. Watch each clip and tap Looks right, pick a close one, or None fit.",
      "To use your own video instead, open the exercise and tap Upload my video.",
    ],
    tips: [
      "The shared library already has stock clips set, so you only need to match exercises you or your clients added.",
      "Clients see the female or male version of a stock clip to match them, where there's both.",
      "Lots of wrong matches? Tap Redo unchecked matches. Ones you've checked stay as they are.",
    ],
    link: { href: "/coach/library", label: "Open the Library" },
    covers: ["src/app/coach/library/page.tsx", "src/app/coach/library/LibraryList.tsx", "src/app/coach/library/[id]/ExerciseEditor.tsx", "src/app/coach/library/review/ReviewMatches.tsx", "src/app/actions/demos.ts"],
    checked: "2026-12-10",
  },
  {
    slug: "your-plan",
    title: "Your plan, card and invoices",
    category: "money",
    keywords: "billing plan subscription card invoice receipt cancel payment failed read only locked free month trial price",
    intro: ["Pay monthly (first month free) or yearly (paid upfront, two months free) by card, handled by Stripe."],
    steps: [
      "Go to Billing (on a phone, it's on the Dashboard).",
      "Tap Change card, see invoices or cancel to open Stripe's secure page.",
      "Change your card, download invoices, or cancel there. Cancelling keeps your app open to the end of the month or year you've paid for.",
    ],
    tips: [
      "If a payment fails, you have 7 days to update your card. A note at the top of every page tells you the date.",
      "After that your app is read only: you and your clients can still sign in and see everything, but nothing new is saved. Nothing is deleted, and it all opens again once payment goes through.",
      "Your card details never touch the app.",
    ],
    link: { href: "/coach/billing", label: "Open Billing" },
    paidOnly: true,
    covers: ["src/app/coach/billing/page.tsx", "src/app/actions/coach-signup.ts", "src/lib/coach-billing.ts"],
    checked: "2026-12-09",
  },
  {
    slug: "client-payments",
    title: "Taking payments from your clients",
    category: "money",
    keywords: "client payments stripe connect card subscription bank transfer kahunas move over recurring charge disconnect",
    intro: ["Connect your own Stripe account and clients pay you by card in the app. The money goes straight to you."],
    steps: [
      "Open Payments and tap Connect Stripe.",
      "Sign in to your Stripe account, or make one. Allow the connection.",
      "If Stripe asks for more details, finish them in Stripe, then tap Check again.",
      "Add your packages, then set each client's package on their Overview.",
    ],
    tips: [
      "Stripe's card fees come out of each payment. Refunds, receipts and payouts are in your Stripe dashboard.",
      "Moving from another app? Clients already paying you through Stripe can stay as they are. Leave them on not managed in the app and they're never paused. Check they show as Active under Customers in Stripe before you close the old app, and ask the old app whether closing it cancels them.",
      "Disconnecting moves card clients to not managed in the app. Anything already running in your Stripe carries on.",
    ],
    link: { href: "/coach/payments", label: "Open Payments" },
    paidOnly: true,
    covers: ["src/app/coach/payments/page.tsx", "src/lib/coach-billing-server.ts", "src/lib/stripe-connect.ts"],
    checked: "2026-12-11",
  },
  // Getting started
  {
    slug: "first-steps",
    title: "Your first 10 minutes",
    category: "start",
    keywords: "start begin new setup set up first day welcome checklist onboarding",
    intro: ["Six quick jobs and you're ready for your first client. A new account shows them as a Get set up list on the Dashboard: some tick themselves, tap the circle for the rest."],
    steps: [
      "Turn on two-step sign-in in Settings. It keeps your clients' data safe if your password ever leaks.",
      "Add your name, colour, logo and app icon in Settings > Branding, so clients see your business from day one.",
      "Put the app on your phone's home screen.",
      "Have a look at Settings > Features and switch off anything you won't use. You can turn it back on any time.",
      "Add yourself a test client, or add your first real one, from Clients > Add client.",
      "Open that client and tap View as client to see exactly what they'll see.",
    ],
    tips: ["Hide the list any time from its bottom corner. It goes by itself once everything is ticked."],
    link: { href: "/coach/settings#two-step", label: "Start with two-step sign-in" },
    covers: ["src/app/coach/settings/page.tsx", "src/app/coach/clients/new/page.tsx", "src/app/actions/modes.ts", "src/components/SetupChecklist.tsx", "src/lib/onboarding.ts"],
    checked: "2026-12-10",
  },
  {
    slug: "branding",
    title: "Your name, colour, logo and app icon",
    category: "start",
    keywords: "branding brand logo icon colour color name business wordmark web address domain look theme",
    intro: ["Make the app look like your business. Clients only ever see your name, colour and logo."],
    steps: [
      "Go to Settings > Branding.",
      "Type your business name, the short name for under the app icon, and your first name as clients should see it.",
      "Pick your colour. The preview on the right (below, on a phone) changes as you go.",
      "Under App icon, pick the background, then choose a square picture. The app makes every icon size for you.",
      "Add a logo if you have one. It shows top left on every screen for you and your clients, and on the sign-in screen. If you haven't chosen an app icon, the app makes one from your logo too.",
      "Tap Save branding.",
    ],
    tips: [
      "Leave a box blank to keep the default.",
      "Clients see the change next time they open the app. Anyone who already added it to their home screen may need to remove it and add it again to see a new icon.",
      "Your app's web address is shown at the top of the page. To use your own domain instead, get in touch with the platform team.",
      "The contact email is public: it's on your privacy page and is where replies to app emails go.",
    ],
    link: { href: "/coach/settings/branding", label: "Open Branding" },
    covers: ["src/app/coach/settings/branding/page.tsx", "src/app/coach/settings/branding/BrandingForm.tsx", "src/app/actions/branding.ts", "src/components/Brand.tsx"],
    checked: "2026-12-09",
  },
  {
    slug: "dashboard",
    title: "Your dashboard at a glance",
    category: "start",
    keywords: "dashboard home overview numbers cards today",
    intro: ["The dashboard shows what needs you today. Tap any card to go straight there."],
    tips: [
      "News from the platform team (new features, planned updates) sits at the top for a couple of weeks.",
      "To do today lists tasks due now or overdue.",
      "New sign-ups to review and Check-ins to reply to are the ones to clear first.",
      "New form answers counts forms clients have sent back that you haven't opened yet.",
      "Cards for switched-off features (Tasks, Vault, Sessions) disappear.",
      "On a phone, the bottom bar holds Dashboard, Clients, Check-ins and Messages. Everything else is on the dashboard.",
    ],
    covers: ["src/app/coach/page.tsx", "src/app/coach/layout.tsx"],
    checked: "2026-12-10",
  },
  {
    slug: "two-step",
    title: "Turn on two-step sign-in",
    category: "start",
    keywords: "two step 2fa mfa authenticator security code password safe backup codes lost phone",
    intro: [
      "On top of your password, you'll type a 6-digit code from an authenticator app on a new device or after signing out. Strongly recommended: you hold all your clients' data.",
    ],
    steps: [
      "Go to Settings and scroll to Two-step sign-in.",
      "Tap Turn on two-step sign-in.",
      "On your phone, tap Open in authenticator app. On a computer, scan the QR code with your phone. iPhone Passwords, Google Authenticator and 1Password all work.",
      "Type the 6-digit code from the app and tap Turn on.",
      "Save the backup codes somewhere safe, away from your phone. You won't see them again.",
    ],
    tips: [
      "Lost your phone? On the code screen, tap Use backup code. Each one works once. Then set two-step up again on your new phone.",
      "Code not accepted? Codes change every 30 seconds, so use the newest one.",
    ],
    link: { href: "/coach/settings#two-step", label: "Open Settings" },
    covers: ["src/components/TwoStep.tsx", "src/app/login/verify/page.tsx", "src/app/coach/settings/page.tsx"],
    checked: "2026-12-09",
  },
  {
    slug: "install-app",
    title: "Put the app on your phone",
    category: "start",
    keywords: "install home screen icon iphone android phone app store download",
    intro: ["It's a web app, so there's nothing to download from an app store. Your clients do the same."],
    steps: [
      "iPhone: open {SITE} in Safari, tap the Share button, then Add to Home Screen.",
      "Android: open {SITE} in Chrome, tap the three dots, then Add to Home screen.",
    ],
    tips: [
      "It then opens full screen, like any other app.",
      "On a new account, the Get set up step on your Dashboard ticks itself the first time you open the app from the icon.",
    ],
    link: { href: "/coach/install", label: "Open the step-by-step guide" },
    covers: ["src/app/manifest.ts", "src/app/coach/install/page.tsx", "src/app/coach/install/InstallGuide.tsx", "src/lib/installed.ts"],
    checked: "2026-12-09",
  },
  {
    slug: "features",
    title: "Turn features on or off",
    category: "start",
    keywords: "features switch switches hide turn off on settings simplify tempo rpe cardio habits peak",
    intro: ["Use only what suits how you coach. Off hides it for you and your clients. Nothing is ever deleted, so switching back on brings it all back."],
    steps: ["Go to Settings.", "Tap a switch. It saves straight away."],
    tips: [
      "Workout builder boxes (tempo, RIR / RPE, warm-up sets and so on) only change what you see when writing workouts. Exercise, sets, reps and rest are always on.",
      "New features arrive switched on.",
      "To set one client differently, see Features for one client.",
      "A greyed-out switch isn't part of your plan. Get in touch if you'd like it.",
    ],
    link: { href: "/coach/settings", label: "Open Settings" },
    covers: ["src/lib/features.ts", "src/components/FeatureSwitches.tsx", "src/app/coach/settings/page.tsx"],
    checked: "2026-12-09",
  },
  {
    slug: "features-one-client",
    title: "Features for one client",
    category: "start",
    keywords: "features one client per client different switch hide competitor peak week stage",
    intro: ["Say only your competitors need Peak week, or one client finds Habits too much. You can set any client-facing feature differently for one person."],
    steps: [
      "Open the client and stay on Overview.",
      "Open the Features card.",
      "Pick On or Off for anything you want different from everyone else. Same follows your Settings.",
    ],
    tips: ["The card's summary shows how many are set differently, so you can spot it later.", "Switched-off tabs disappear from that client's page too."],
    covers: ["src/components/FeatureSwitches.tsx", "src/app/coach/clients/[id]/page.tsx", "src/components/ClientTabs.tsx"],
    checked: "2026-12-10",
  },
  {
    slug: "view-as-client",
    title: "See the app as your client",
    category: "start",
    keywords: "view as client preview see what client sees read only test",
    intro: ["Check what a client sees before you tell them it's there. It's read only, so you can't change anything by accident."],
    steps: [
      "Open the client.",
      "Tap View as client at the top.",
      "Tap Back to coaching when you're done.",
    ],
    tips: ["The one thing you can do in there is log a workout with them in person: tap Start on a session in Train.", "It switches off by itself after 4 hours."],
    covers: ["src/app/actions/modes.ts", "src/app/app/layout.tsx", "src/app/coach/clients/[id]/page.tsx"],
    checked: "2026-12-11",
  },
  {
    slug: "my-training",
    title: "Use the app for your own training",
    category: "start",
    keywords: "my training own workouts myself coach train log personal mode switch",
    intro: ["You can log your own workouts and food in the client side of the app, as your own client."],
    steps: ["Tap My training at the top of the menu.", "Use it like a client would.", "Tap Back to coaching to return."],
    tips: ["Your own plan is written from Clients, like anyone else's."],
    covers: ["src/app/actions/modes.ts", "src/app/coach/layout.tsx"],
    checked: "2026-12-10",
  },

  // Your clients
  {
    slug: "add-client",
    title: "Add a client yourself",
    category: "clients",
    keywords: "add client new invite link email set up existing move over transfer",
    intro: ["Best for clients you already coach elsewhere. You add them, then send them a link to pick a password and fill in their details."],
    steps: [
      "Go to Clients and tap Add client.",
      "Type their name and email, then tap Add client.",
      "Copy the link, or the ready-written message, and send it to them however you normally talk.",
      "When they've filled in their details, they go straight to Active. There's no review step, as you've already said yes.",
    ],
    tips: [
      "The link works once, for 7 days. If it runs out, open their profile and tap New invite link.",
      "Their profile shows whether they've opened the link and started the sign-up form.",
      "Your plan has a client limit, shown on the Dashboard. Get in touch if you need more places.",
      "Moving lots of clients over? Use Add several on the Clients page.",
    ],
    link: { href: "/coach/clients/new", label: "Add a client" },
    covers: ["src/app/coach/clients/new/AddClientForm.tsx", "src/app/coach/clients/new/page.tsx", "src/app/actions/invite.ts", "src/components/InviteLink.tsx", "src/components/NewInviteLink.tsx", "src/lib/invite-days.ts", "src/app/actions/intake.ts"],
    checked: "2026-12-10",
  },
  {
    slug: "add-clients-bulk",
    title: "Add several clients at once",
    category: "clients",
    keywords: "bulk import list csv many clients move over transfer switch kahunas hubfit trainerize truecoach everfit invite links",
    intro: ["For moving your clients over from another app. Paste a list or add a CSV and get a sign-up link for each one."],
    steps: [
      "Tell your clients you're moving to this app, so the link isn't a surprise.",
      "Go to Clients and tap Add several.",
      "Paste one client per line, name then email, or add a CSV of your client list. Tap Check the list.",
      "Fix any names marked Check the name, remove repeats, then tap Add.",
      "Tap Copy message beside each client and send it however you normally talk. Or Copy all links, or Download as CSV.",
    ],
    tips: [
      "Up to 50 at a time, within your plan's client limit.",
      "Nothing is emailed for you. Each link works once, for 7 days. If one runs out, open their profile and tap New invite link.",
      "Their past check-ins, photos and logs don't come over. Keep anything you need in that client's Vault.",
    ],
    link: { href: "/coach/clients/bulk", label: "Add several clients" },
    covers: ["src/app/coach/clients/bulk/page.tsx", "src/app/coach/clients/bulk/BulkAddClients.tsx", "src/lib/bulk-clients.ts", "src/app/actions/invite.ts"],
    checked: "2026-12-10",
  },
  {
    slug: "sign-up-link",
    title: "Let clients sign up themselves",
    category: "clients",
    keywords: "sign up link join share instagram bio website apply new client signup",
    intro: ["Share one link and new clients create their own account and answer your sign-up questions. It takes them about 10 minutes."],
    steps: [
      "Share {SITE}/join, for example in your Instagram bio or emails.",
      "They answer 7 quick steps: about them, goals, gym, health questions and consent.",
      "They show on your dashboard under New sign-ups to review.",
    ],
    tips: ["Nobody gets a plan until you accept them, so there's no rush and no risk."],
    covers: ["src/app/join/page.tsx", "src/app/welcome/IntakeForm.tsx"],
    checked: "2026-12-09",
  },
  {
    slug: "review-sign-up",
    title: "Review and accept a new sign-up",
    category: "clients",
    keywords: "review accept pending new sign up answers health approve start coaching",
    intro: ["New sign-ups wait for you to read their answers before you take them on."],
    steps: [
      "Tap New sign-ups to review on the dashboard, then the client.",
      "Read the cards on Overview. Health check opens by itself if they answered yes to anything.",
      "Tap Accept as a client at the top. They're now Active.",
      "Write their programme on Training and their plan on Nutrition.",
    ],
    tips: ["A yes on the health questions isn't a no. It's a nudge to ask before you programme around it."],
    covers: ["src/components/StatusControl.tsx", "src/app/coach/clients/[id]/page.tsx", "src/app/coach/page.tsx"],
    checked: "2026-12-10",
  },
  {
    slug: "client-statuses",
    title: "What the client labels mean",
    category: "clients",
    keywords: "status statuses label active paused ended pending signing up trial self guided meaning",
    intro: ["Every client has one label in your client list."],
    tips: [
      "Filling in sign-up: they've an account but haven't finished the questions.",
      "To review: they've finished and are waiting for you to accept them.",
      "Active: you're coaching them.",
      "Paused: a break, for example a holiday month. Their app still works.",
      "Ended: coaching has stopped and their app is locked. Everything is kept.",
    ],
    covers: ["src/app/coach/clients/page.tsx", "src/components/StatusControl.tsx", "src/components/ManageClient.tsx"],
    checked: "2026-12-10",
  },
  {
    slug: "pause-end-delete",
    title: "Pause, end or delete a client",
    category: "clients",
    keywords: "pause end stop delete remove leave cancel restart data gdpr erase",
    intro: ["Pause and End can both be undone. Delete can't."],
    steps: [
      "Pause: tap Pause at the top of the client's page. Restart brings them back.",
      "End: open Manage client at the bottom of Overview and tap End coaching. It locks their app and keeps everything. Restart coaching at the top undoes it.",
      "Delete: in Manage client, open Delete permanently, type their name and tap Delete everything.",
    ],
    tips: [
      "Only delete when someone asks for their data to be deleted, or 12 months after they leave, as the privacy policy says.",
      "Delete removes their account, answers, plans, logs, check-ins, messages, photos and videos for good.",
      "Clients can ask from Help > Delete my account. It arrives in Support as \"Please delete my account\". Cancel any card subscription first, then delete them within 30 days.",
    ],
    covers: ["src/components/ManageClient.tsx", "src/components/StatusControl.tsx", "src/app/actions/coach.ts", "src/app/app/delete-account/page.tsx", "src/app/actions/account.ts"],
    checked: "2026-12-10",
  },
  {
    slug: "forms",
    title: "Send your own forms",
    category: "checkins",
    keywords: "form forms questionnaire survey intake welcome review feedback questions custom check-in photo scale repeat",
    intro: ["Build your own questionnaires (welcome, end of block, anything) and send them to clients. Answers land on the client's Forms tab."],
    steps: [
      "Open Forms and tap + New form, or copy a ready-made one.",
      "Add questions: short or long answer, number, scale 1-10, choice, tick all that apply, yes/no, photo or date. Tick Optional on any they can skip.",
      "Tap Save.",
      "Under Send, pick clients (or Everyone), a due date and whether it repeats, then tap Send.",
      "Or pick Add to their check-in: the questions are then asked at every check-in until you take it off.",
    ],
    tips: [
      "Clients see a card on Home. Answers save as they go, so they can finish later.",
      "With a due date, they get one reminder email on that day if it isn't done. You don't get pinged: new answers show on your Dashboard and in Forms.",
      "Scale answers show last time's score from the same form.",
      "Editing a form never changes answers already given. Take back removes a form nobody has sent yet.",
      "Answers and photos are seen only by the client and you. Health questions here don't hold anyone's plan; the sign-up health questions still do that.",
    ],
    link: { href: "/coach/forms", label: "Open Forms" },
    covers: [
      "src/app/coach/forms/page.tsx",
      "src/app/coach/forms/[id]/page.tsx",
      "src/app/coach/forms/[id]/FormEditor.tsx",
      "src/app/coach/clients/[id]/forms/page.tsx",
      "src/app/actions/forms.ts",
      "src/lib/forms.ts",
      "src/lib/forms-server.ts",
      "src/app/app/forms/[id]/FillForm.tsx",
      "src/app/coach/clients/[id]/checkins/page.tsx",
    ],
    checked: "2026-12-10",
  },
  {
    slug: "scheduled-messages",
    title: "Schedule a message",
    category: "checkins",
    keywords: "schedule later timer send later delay automatic time zone email message group everyone",
    intro: ["Write a message now and it goes out later, as a normal message from you. Handy when your clients live in another time zone."],
    steps: [
      "Open Messages, then Scheduled.",
      "Open Schedule a message and pick who it's to: some clients (each gets their own copy) or a group chat.",
      "Write the message. Tap + first name to drop in each person's name.",
      "Pick a day and time. Their time means it lands at that hour where each client lives. My time means your hour.",
      "Tick Email it to them too if you want an email copy as well, then tap Schedule.",
    ],
    tips: [
      "Waiting messages can be edited, sent now or cancelled until they go.",
      "Clients see it as an ordinary message from you, with no \"scheduled\" label.",
      "Messages go out within 5 minutes of the time you pick.",
    ],
    link: { href: "/coach/messages/scheduled", label: "Open Scheduled" },
    covers: ["src/app/coach/messages/scheduled/page.tsx", "src/app/coach/messages/scheduled/[id]/page.tsx", "src/components/scheduled/ScheduleForm.tsx", "src/app/actions/scheduled.ts", "src/components/MessagesTabs.tsx"],
    checked: "2026-12-10",
  },
  {
    slug: "message-sequences",
    title: "Sequences: messages on set days",
    category: "checkins",
    keywords: "sequence onboarding welcome automation drip day 3 automatic series start accept sign up",
    intro: ["A sequence sends your own messages on set days, like Day 0: welcome, Day 3: how's it going? You choose the steps, the words and the timing."],
    steps: [
      "Open Messages, Scheduled, then Sequences.",
      "Open New sequence, give it a name and choose when it starts: when you accept a client, when they sign up, or only when you add them by hand. Or start from the welcome example and change it.",
      "Add each message with its day and time. Day 0 is the day it starts. Times are the client's own.",
      "Tap Turn on. Nothing is sent while it's off.",
    ],
    tips: [
      "To start it for clients you already have, open + Add clients. Their Day 0 is today.",
      "Stop takes one client out. Turn off pauses it for everyone.",
      "A message you add later doesn't go to people who are already past that day.",
      "You can have as many sequences as you like, for example one for prep and one for off-season.",
    ],
    link: { href: "/coach/messages/scheduled/sequences", label: "Open Sequences" },
    covers: ["src/app/coach/messages/scheduled/sequences/page.tsx", "src/app/coach/messages/scheduled/sequences/[id]/page.tsx", "src/app/actions/scheduled.ts", "src/lib/scheduled.ts"],
    checked: "2026-12-10",
  },
  {
    slug: "checkin-nudge",
    title: "Check-in nudge",
    category: "checkins",
    keywords: "check-in reminder nudge chase late forgot check in day automatic",
    intro: ["On a client's check-in day, if they haven't checked in yet, they get your message at the time you choose. No chasing by hand."],
    steps: [
      "Open Messages, Scheduled, then Check-in nudge.",
      "Tick Send a check-in nudge, pick the time (their time) and write the message.",
      "Choose how recent a check-in counts, so anyone who checked in a day early isn't nudged, then tap Save.",
    ],
    tips: [
      "It only goes to clients with a check-in day set. Set it on the client's Check-ins page.",
      "To turn it off for one client, untick Check-in nudge on their Check-ins page.",
    ],
    link: { href: "/coach/messages/scheduled/nudge", label: "Open Check-in nudge" },
    covers: ["src/app/coach/messages/scheduled/nudge/page.tsx", "src/app/coach/clients/[id]/checkins/page.tsx", "src/app/actions/checkins.ts"],
    checked: "2026-12-10",
  },
];

/** Words to search on for an article: everything a coach can read in it. */
export const coachArticleText = (a: CoachArticle) => [...a.intro, ...(a.steps ?? []), ...(a.tips ?? [])];
