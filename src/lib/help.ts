// Help centre (Adam, 1 Dec 2026 NZ): short articles in Adam's voice, matched to each client's plan.
// The starter articles live here. Adam can add his own from Coach > Support (table help_articles, SQL 0049).
// Shared by server and client components, so nothing server-only in here.

import { SELF_GUIDED } from "@/lib/self-guided";
import type { FeatureKey } from "@/lib/features";

export type HelpPlan = "self" | "coached" | "trial";
export type HelpCategory = "start" | "plan" | "food" | "train" | "bill" | "health";

export type HelpArticle = {
  slug: string;
  title: string;
  category: HelpCategory;
  /** Who sees it. Left out: everyone. */
  plans?: HelpPlan[];
  /** Extra words people might search with. */
  keywords: string;
  /** Paragraphs. */
  body: string[];
  link?: { href: string; label: string };
  /** Hidden when the coach has switched this feature off for the client. */
  feature?: FeatureKey;
};

export const CATEGORIES: { key: HelpCategory; label: string }[] = [
  { key: "start", label: "Getting started" },
  { key: "plan", label: "Plan and check-ins" },
  { key: "food", label: "Food and swaps" },
  { key: "train", label: "Training" },
  { key: "bill", label: "Billing and account" },
  { key: "health", label: "Health and injuries" },
];

export const PLAN_LABEL: Record<HelpPlan, string> = { self: "Self-guided", coached: "Lifestyle or Prep", trial: "Free trial" };

export const TOPICS = [
  { value: "app", label: "App problem" },
  { value: "billing", label: "Billing" },
  { value: "plan", label: "My plan" },
  { value: "other", label: "Something else" },
] as const;
export type Topic = (typeof TOPICS)[number]["value"];
export const topicLabel = (t: string) => TOPICS.find((x) => x.value === t)?.label ?? "Something else";

/** Which set of articles a client sees. Pending (applied, not yet accepted) counts as coached. */
export function helpPlanFor(status: string): HelpPlan {
  if (status === "self_guided") return "self";
  if (status === "trial") return "trial";
  return "coached";
}

/** Self-guided and trial clients use the Contact support form; coached clients message Adam as usual. */
export const usesSupportForm = (plan: HelpPlan) => plan !== "coached";

/** Promised reply time, in working days (Mon to Fri). */
export const REPLY_WORKING_DAYS = 2;

const PRICE = SELF_GUIDED.monthly;

export const ARTICLES: HelpArticle[] = [
  // Getting started
  {
    slug: "how-self-guided-works",
    title: "How self-guided works",
    category: "start",
    plans: ["self"],
    keywords: "start begin how works plan habits",
    body: [
      `Your plan is written by me and adjusts itself every 2 weeks, based on what you log. There are no weekly messages or check-in replies from me, which is how it stays at £${PRICE} a month.`,
      "Four habits make it work: weigh in each morning, log your food, log your sets, and check in when it's due. Home shows your streaks so you can see how you're getting on.",
    ],
    link: { href: "/app/how-it-works", label: "See the 4 habits" },
  },
  {
    slug: "how-coaching-works",
    title: "How coaching with me works",
    category: "start",
    plans: ["coached"],
    keywords: "start begin how works coaching coach reply video time zone",
    body: [
      "I write your plan and change it from your check-ins. Check in each week and I'll reply, often with a short video.",
      "For anything between check-ins, use Messages. It isn't instant chat, so I'll reply as soon as I can, and if we're in different time zones that may be overnight for you.",
    ],
  },
  {
    slug: "how-the-trial-works",
    title: "How your free trial works",
    category: "start",
    plans: ["trial"],
    keywords: "start begin trial free how works days",
    body: [
      "You've got 14 days with a starter plan picked from your answers. Log your food, weigh-ins and workouts and see how the app fits your week.",
      "When it ends you can still look back at everything, and pick a plan if you'd like to carry on.",
    ],
  },
  {
    slug: "weighing-in",
    title: "How to weigh in properly",
    category: "start",
    keywords: "weigh weight scales morning average bodyweight",
    body: [
      "First thing in the morning, after the loo, before food or drink, same scales on a hard floor.",
      "Don't read too much into one day. Water, salt, sleep and your cycle all move the number. Your 7-day average is what matters.",
    ],
  },
  {
    slug: "add-to-home-screen",
    title: "Putting the app on your home screen",
    category: "start",
    keywords: "install home screen icon iphone android app store download",
    body: [
      "On iPhone, open the app in Safari, tap the Share button, then Add to Home Screen. On Android, open it in Chrome, tap the three dots, then Add to Home screen.",
      "It then opens like any other app, no App Store needed.",
    ],
  },
  {
    slug: "sign-in-trouble",
    title: "I can't sign in",
    category: "start",
    keywords: "sign in login password forgot reset email confirm locked change new",
    body: [
      "Check you're using the same email you signed up with. If you've forgotten your password, tap Forgotten your password on the sign-in page and we'll email you a link.",
      "Just signed up? Look for the confirmation email, including your junk folder, and tap the link in it first.",
      "Still stuck? Message your coach. They can email you a reset link or set a new password for you. Once you're in, you can change it from Help > Change password.",
    ],
  },

  // Plan and check-ins
  {
    slug: "check-in-due",
    title: "When is my check-in due?",
    category: "plan",
    plans: ["self"],
    keywords: "check-in checkin due when fortnight review reminder",
    body: [
      "Your first check-in is 7 days after you start. After that it's every 2 weeks from your last one.",
      "Any day suits. You'll get an email reminder when it's due, and Home shows it too.",
    ],
  },
  {
    slug: "weekly-check-in",
    feature: "checkins",
    title: "Your weekly check-in",
    category: "plan",
    plans: ["coached", "trial"],
    keywords: "check-in checkin due when week reply photos",
    body: [
      "Fill it in on the Check-in tab. Honest answers help far more than perfect ones, so tell me how the week really went.",
      "As soon as you send it, you'll see your week at a glance: your weight change, sessions done, steps and which scores went up or down.",
      "I read every one and reply, often with a video. If you've sent form videos, I might draw on one and send it back with my reply. Going away? Holiday mode pauses check-ins while you're off.",
    ],
    link: { href: "/app/checkin", label: "Go to Check-in" },
  },
  {
    slug: "daily-check-in",
    feature: "daily",
    title: "Daily check-in",
    category: "plan",
    plans: ["coached", "self"],
    keywords: "daily check-in mini quick scores every day energy mood sleep note",
    body: [
      "Prefer to note how each day went rather than remember the whole week? Tap Score today on the Daily check-in card on Home. A few taps and an optional note, about 30 seconds.",
      "When you do your main check-in, your scores start at your averages from those days and your days are listed, so you don't repeat yourself. Change any score that doesn't sum up the week.",
      "It's optional. Don't want it? Hide the card with Edit home.",
    ],
    link: { href: "/app", label: "Go to Home" },
  },
  {
    slug: "forms",
    title: "Forms to fill in",
    category: "plan",
    keywords: "form forms questionnaire questions survey review fill in due reminder photos",
    body: [
      "Now and then I'll send you a form, like a welcome questionnaire or an end of block review. It shows as a card on Home.",
      "Your answers save as you go, so you can stop and finish later. Once you tap Send they come to me, and you can look back at them any time in Forms.",
    ],
    link: { href: "/app/forms", label: "Go to Forms" },
  },
  {
    slug: "calories-didnt-change",
    title: "Why didn't my calories change?",
    category: "plan",
    plans: ["self"],
    keywords: "calories change same review why stuck targets",
    body: [
      "If things are moving at the right speed, the best change is no change.",
      "Your plan also holds steady if there wasn't enough logged to be fair (at least 8 weigh-ins and enough food days a fortnight), or if you ticked holiday or ill.",
    ],
  },
  {
    slug: "change-my-plan-self",
    title: "Changing exercises, days or meals",
    category: "plan",
    plans: ["self"],
    keywords: "swap exercise days change plan shorter session meals",
    body: [
      "At each check-in, use Anything you'd like to change? to swap an exercise, train fewer days, shorten sessions or change your meals. It changes straight away and you can undo it.",
      "You can also build your own workouts under Train and your own meal days under Nutrition.",
    ],
  },
  {
    slug: "change-my-plan-coached",
    title: "Changing my plan",
    category: "plan",
    plans: ["coached", "trial"],
    keywords: "swap exercise days change plan calories programme",
    body: [
      "Tell me in your check-in or in Messages and I'll update it. To swap a single food, tap Swap next to it on your Nutrition page.",
    ],
  },
  {
    slug: "streaks",
    title: "How streaks work",
    category: "plan",
    plans: ["self"],
    keywords: "streak streaks home missed",
    body: [
      "Home counts your weigh-ins and food days over the fortnight. You need 8 of each for a fair review.",
      "Missed a day? Just carry on. It's the fortnight that counts, not perfection.",
    ],
  },
  {
    slug: "change-an-earlier-day",
    title: "Changing an earlier day",
    category: "plan",
    keywords: "edit past day yesterday forgot missed log change fix wrong steps weight weigh-in food water workout cardio class habits history",
    body: [
      "Forgot to log something, or put it in wrong? Most things can be fixed after the day has gone.",
      "Steps, weight and habits: tap History at the top of the screen, pick the day on the week strip (use ‹ Week before for older ones), then tap Add or Change.",
      "Food and water: on Food, tap the ‹ arrow beside the date to go back a day, then log or change it as normal. From History, See or change this day's food takes you straight there.",
      "Workouts: on Train, open it under Recent workouts to fix a weight, reps or your note. A workout can't be logged to an earlier day yet, so log it on the day if you can.",
      "Cardio: forgot to log it? In History, pick the day and tap + Add cardio. If it was one of your set sessions, choose it under Which one? so it's ticked off. Tap Edit on any cardio there to change or remove it. On Train, + Log extra cardio also lets you pick a day this week.",
      "Classes: tap Edit on it in this week's list on Train to change the minutes or move it to another day this week.",
    ],
    link: { href: "/app/history", label: "Open History" },
  },
  {
    slug: "going-on-holiday",
    title: "Going on holiday",
    category: "plan",
    keywords: "holiday away travel trip hotel pause",
    body: ["Set your dates in Holiday mode. Your workouts switch to what you'll have with you, food can get simpler, and check-ins pause until you're back."],
    link: { href: "/app/holiday", label: "Open Holiday mode" },
  },

  // Food and swaps
  {
    slug: "swap-a-food",
    feature: "food",
    title: "Swapping a food",
    category: "food",
    keywords: "swap food don't like replace alternative",
    body: ["Tap Swap next to any food on your Nutrition page. You'll see 2 recommended swaps with the grams worked out, or you can search for anything else."],
  },
  {
    slug: "week-ahead",
    feature: "food",
    title: "Seeing your week of food",
    category: "food",
    keywords: "week weekly ahead tomorrow meal plan download pdf png image print save photos options prep",
    body: [
      "On Food, tap See my week ahead for the next 7 days, with the right meals or targets on each day. If a meal has options, tap the one you fancy for each day. Your shopping list follows your picks.",
      "No set training days? Tap what kind of day each one is, such as Training day or Rest day, and its meals fill in. Plans changed? Just tap the other one. Any day you leave shows the menus to choose from, on screen and in your download.",
      "To keep a copy, tap the download arrow at the top and choose PDF or Image (PNG). On a phone you can save it to Files or Photos, print it or send it on. If your plan changes, download it again so your copy is up to date.",
    ],
  },
  {
    slug: "eating-out",
    feature: "eatout",
    title: "Eating out",
    category: "food",
    keywords: "restaurant eating out menu takeaway pub",
    body: ["Tap Get help choosing and take a photo of the menu. You'll get a few sensible picks from what's actually on it, then log what you had as normal."],
  },
  {
    slug: "barcode",
    feature: "food",
    title: "Scanning a barcode",
    category: "food",
    keywords: "barcode scan scanner camera food packet",
    body: [
      "In the food picker, tap Scan and point your camera at the barcode. If it isn't found, you can add it yourself and it's saved for next time.",
      "Camera won't open on iPhone? Go to Settings, then Safari, then Camera, and choose Allow.",
    ],
  },
  {
    slug: "logging-food-fast",
    feature: "food",
    title: "Logging food quicker",
    category: "food",
    keywords: "log food quick fast saved meals same as yesterday diary",
    body: [
      "Eat the same breakfast most days? Save it as a meal and add it in one tap, or use Same as yesterday. Your recent foods show first when you search.",
      "Eggs, bread, bananas, rice cakes and other whole foods are counted, so just type how many. Want to weigh it? Tap Weigh it instead.",
    ],
  },
  {
    slug: "my-recipes",
    feature: "food",
    title: "Making your own recipes",
    category: "food",
    keywords: "recipe recipes own make create cook batch ingredients servings portions macros log",
    body: [
      "On Food, tap My recipes, name your recipe and tap Create recipe. Add everything that goes in for the whole recipe, and how many portions it makes. The macros per portion are worked out for you.",
      "To log it, tap My recipes under any meal in your diary, choose how many portions, and tap Log it. Each ingredient goes in on its own, so you can change any amount after.",
      "Your recipes are private to you and your coach.",
    ],
  },
  {
    slug: "logging-water",
    feature: "water",
    title: "Logging water",
    category: "food",
    keywords: "water drink ml litres bottle log amount other",
    body: ["Tap + 250, + 500 or + 750 ml on Home or Food. For anything else, type the amount in ml in the Other amount box and tap Add. Logged too much? Type it in and tap − to take it off."],
  },

  {
    slug: "shopping-list",
    feature: "shopping",
    title: "Shopping list and food at home",
    category: "food",
    keywords: "shopping list shop supermarket trolley stock cupboard fridge running low",
    body: [
      "On Food, tap Shopping list & stock. Your list is made from your plan: tap items as they go in the trolley.",
      "Stock keeps track of what's at home. After a shop, tap Add ticked to Stock. Each time you log a food it comes off, so you can see what's running low.",
    ],
    link: { href: "/app/food/shopping", label: "Open Shopping list" },
  },
  // Training
  {
    slug: "logging-sets",
    feature: "train",
    title: "Logging sets and drop sets",
    category: "train",
    keywords: "log sets reps weight drop set intensifier rir rpe progression target weight this week deload re-test",
    body: [
      "Tap each set to log your weight and reps. For drop sets, mini-sets and clusters, tap the panel beside the set and log each part.",
      "Got a set wrong after you finished? Open the workout under Recent workouts on Train and fix it.",
      "A pink box with a weight on an exercise is the weight to lift today. Tap the tick on an empty set to fill it in. Get every rep and it moves on next time. If you can't get the reps, log what you did: it waits for you.",
    ],
  },
  {
    slug: "logging-sprints",
    feature: "train",
    title: "Logging sprints, jumps and carries",
    category: "train",
    plans: ["coached"],
    keywords: "sprint time seconds jump cm carry metres athlete sport speed power match club training new best",
    body: [
      "If you play a sport and your coach has set you up as an athlete, your sessions come in parts: speed, power, strength, robustness, then core and neck. Do them in that order, so the fast work comes while you're fresh.",
      "For a sprint, time your best rep of each set on a phone and put the seconds in. For a jump, put your best one in cm. Carries take the weight and the metres. Holds and throws are just a tick.",
      "Can't time or measure it? Tick the set and move on. Beat your best and it tells you.",
    ],
  },
  {
    slug: "exercise-demos",
    feature: "train",
    title: "How do I do this exercise?",
    category: "train",
    keywords: "demo video how exercise form technique",
    body: ["In your workout, tap Demo next to the exercise to watch how it's done, where there's a video. If you're not sure, pick a weight you can control and focus on a smooth, full range."],
  },

  {
    slug: "gym-classes",
    feature: "classes",
    title: "Logging a gym class",
    category: "train",
    keywords: "class classes les mills bodypump spin pilates yoga city fitness group",
    body: [
      "On Train, tap + Log a class in the Classes card. Pick your class, check whether it was cardio, weights, core or recovery, then add your minutes.",
      "Can't see your class? Tap Create your own and it's saved for next time. Only cardio classes count towards your weekly cardio minutes.",
    ],
  },

  {
    slug: "past-workouts",
    feature: "history",
    title: "Finding a past workout",
    category: "train",
    keywords: "past old previous workout history last week logged find see sets weights",
    body: [
      "On Train, Recent workouts lists what you've logged. Tap one to see it or fix it.",
      "For anything older, tap History at the top of the screen and pick a day. Use ‹ Week before to go further back. Each day shows your food, sets, cardio and check-ins.",
    ],
    link: { href: "/app/history", label: "Open History" },
  },
  {
    slug: "swap-exercise",
    feature: "swap",
    title: "Swapping an exercise",
    category: "train",
    keywords: "swap exercise machine busy taken change replace alternative today",
    body: [
      "Machine taken, or something doesn't feel right? In your workout, tap ⇄ Swap exercise. Pick one of the suggestions or search for another. Your sets and reps stay the same.",
      "It's for today only, and your coach can see what you swapped. Changed your mind? Tap Back to the original.",
    ],
  },
  {
    slug: "own-workouts",
    feature: "own",
    title: "Adding sets, exercises or your own workout",
    category: "train",
    keywords: "add set extra exercise own workout build my workouts own exercise create",
    body: [
      "In a workout, tap + Add a set or + Add an exercise. Can't find the exercise? Type its name and add it as your own.",
      "To build a whole workout of your own, tap Build a workout under My workouts on Train.",
    ],
  },
  // Billing and account
  {
    slug: "cancel-self",
    title: "How do I cancel?",
    category: "bill",
    plans: ["self"],
    keywords: "cancel stop subscription end leave",
    body: [
      "Go to Account, then Change card, see receipts or cancel. Tap Cancel plan and that's it, no need to message anyone.",
      "You keep full use of your app until the end of the month you've paid for. After that you can still look back at everything, you just can't add anything new.",
    ],
    link: { href: "/app/subscribe", label: "Go to Account" },
  },
  {
    slug: "card-self",
    title: "Changing my card or a failed payment",
    category: "bill",
    plans: ["self"],
    keywords: "card payment failed declined update billing receipts invoice",
    body: [
      "Go to Account, then Change card, see receipts or cancel. You can update your card and download receipts there.",
      "If a payment fails, you've got 7 days to sort it before your app goes read-only.",
    ],
    link: { href: "/app/subscribe", label: "Go to Account" },
  },
  {
    slug: "when-charged",
    title: "When am I charged?",
    category: "bill",
    plans: ["self"],
    keywords: "charged charge free days trial pay when price twice",
    body: [
      `Your ${SELF_GUIDED.freeDays} free days start when you add your card. Your first £${PRICE} is taken when they end, then on the same date each month.`,
      "Seeing two payments? Your bank may show a small hold from when your card was checked. It drops off by itself within a few days.",
    ],
  },
  {
    slug: "refunds",
    title: "Refunds",
    category: "bill",
    plans: ["self"],
    keywords: "refund money back cooling off",
    body: ["Send me a message through Contact support and I'll look at it with you. The details are in the self-guided terms."],
    link: { href: "/terms", label: "Read the terms" },
  },
  {
    slug: "move-to-coaching",
    title: "Moving to coaching with me",
    category: "bill",
    plans: ["self", "trial"],
    keywords: "upgrade coached coaching prep lifestyle coach personal",
    body: ["If you'd like me checking in with you each week, have a look at Lifestyle and Prep coaching. Everything you've logged comes with you."],
    link: { href: "/app/join-coaching", label: "See coaching options" },
  },
  {
    slug: "paying-coached",
    title: "Paying for coaching",
    category: "bill",
    plans: ["coached"],
    keywords: "pay payment card bank transfer charged price receipt upfront paused late",
    body: [
      "Paying by card? Tap Payments at the top of the app to pay, change your card or see receipts. Your card details go to Stripe, never to this app.",
      "Paying by bank transfer? Your bank details are in your welcome message, or ask me in Messages.",
      "If a payment is late, your plan pauses until it's paid. Nothing you've logged is lost, and it all comes straight back. Need a bit more time? Just tell me.",
    ],
  },
  {
    slug: "sessions-in-person",
    feature: "sessions",
    title: "Sessions with me in person",
    category: "train",
    plans: ["coached"],
    keywords: "session in person gym pt personal training pack sessions left next session cancel book",
    body: [
      "If we train together in the gym, your Home shows your next session, how many sessions are left in your pack and what we did last time. I log the session as we go, so you don't need to.",
      "Can't make it? Let me know in good time. Your Home says how much notice I need.",
      "If anything's left to pay, it shows on your Home too.",
    ],
  },
  {
    slug: "ending-coaching",
    title: "Pausing or ending coaching",
    category: "bill",
    plans: ["coached"],
    keywords: "cancel stop end pause leave card",
    body: ["Just let me know in Messages before your next payment's due. No forms, no fuss. Paying by card? You can also cancel from Payments, then Change card, see receipts or cancel."],
  },
  {
    slug: "trial-ends",
    title: "What happens when my trial ends?",
    category: "bill",
    plans: ["trial"],
    keywords: "cancel end trial charged pay card finish",
    body: ["Nothing is charged. Your app goes read-only, so you can look back at everything, and you can pick a plan from Coaching options if you'd like to carry on."],
    link: { href: "/app/join-coaching", label: "See coaching options" },
  },
  {
    slug: "my-data",
    title: "Your data and privacy",
    category: "bill",
    keywords: "data privacy delete account gdpr photos",
    body: ["Your photos, logs and check-ins are private to you and me. The privacy policy explains what's kept and why. To delete your account and everything in it, go to Help, then Delete my account at the bottom."],
    link: { href: "/app/delete-account", label: "Delete my account" },
  },

  // Health and injuries
  {
    slug: "injury",
    title: "I've picked up an injury",
    category: "health",
    keywords: "injury injured pain hurt sore niggle",
    body: [
      "If something hurts sharply, stop that exercise and see your GP or a physio. The app can't diagnose anything.",
      "For niggles, tell me so we can work around it. On self-guided, use Anything you'd like to change? at your check-in and tick Sore area: your plan swaps out the exercises that load it.",
    ],
  },
  {
    slug: "unwell",
    title: "Ill, pregnant or on new medication",
    category: "health",
    keywords: "ill sick unwell pregnant pregnancy medication doctor condition",
    body: [
      "If you're ill, rest. Tick Ill at your next check-in and your plan holds steady.",
      "If you're pregnant or have a new health condition or medication, please speak to your GP before carrying on, and let me know so I can pause or change your plan.",
    ],
  },
];

export type HelpItem = Omit<HelpArticle, "plans"> & { plans?: HelpPlan[] };

/** Articles a plan sees, starter ones first then Adam's own. */
export function articlesFor(plan: HelpPlan, extra: HelpItem[] = [], features?: Partial<Record<FeatureKey, boolean>>) {
  return [...ARTICLES, ...extra].filter((a) => (!a.plans || a.plans.includes(plan)) && !(a.feature && features && features[a.feature] === false));
}

export const MOST_ASKED: Record<HelpPlan, string[]> = {
  self: ["cancel-self", "calories-didnt-change", "check-in-due", "injury"],
  coached: ["paying-coached", "weekly-check-in", "going-on-holiday", "injury"],
  trial: ["trial-ends", "how-the-trial-works", "weighing-in", "injury"],
};

/** Simple word match on title, keywords and text. Best matches first. */
export function searchArticles<T extends Pick<HelpArticle, "title" | "keywords" | "body">>(q: string, list: T[]): T[] {
  const words = q
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter((w) => w.length > 2);
  if (!words.length) return [];
  return list
    .map((a) => {
      const title = a.title.toLowerCase();
      const keys = a.keywords.toLowerCase();
      const text = a.body.join(" ").toLowerCase();
      let score = 0;
      for (const w of words) {
        const stem = w.length > 4 ? w.replace(/(ing|ed|es|s)$/, "") : w;
        if (title.includes(stem)) score += 3;
        if (keys.includes(stem)) score += 2;
        else if (text.includes(stem)) score += 1;
      }
      return { a, score };
    })
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score)
    .map((x) => x.a);
}

/** The date a reply is due: N working days (Mon to Fri) after a moment, as YYYY-MM-DD in the given time zone. */
export function replyByDate(from: string | Date, tz = "Europe/London", days = REPLY_WORKING_DAYS) {
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(from));
  const d = new Date(`${ymd}T12:00:00Z`);
  let left = days;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) left--;
  }
  return d.toISOString().slice(0, 10);
}

export const niceDate = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
export const shortDate = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** Adam's own article from the database, in the same shape as the starter ones. */
export function fromDb(r: { id: string; title: string; body: string; category: string; plans: string[] | null; keywords: string | null }): HelpItem {
  return {
    slug: `a-${r.id}`,
    title: r.title,
    category: (CATEGORIES.some((c) => c.key === r.category) ? r.category : "start") as HelpCategory,
    plans: (r.plans ?? []).filter((p): p is HelpPlan => p === "self" || p === "coached" || p === "trial"),
    keywords: r.keywords ?? "",
    body: r.body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean),
  };
}

export const STATUS_LABEL: Record<string, string> = { open: "Waiting", answered: "Answered", closed: "Sorted" };
