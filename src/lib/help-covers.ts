// Keeps the CLIENT help articles (src/lib/help.ts) true to the app, the same way coach-help.ts does.
// For each article: the files it describes (covers) and the date it was last checked against them.
// `npm run help:check` lists any whose files changed since, and any article missing from here.
// When a change touches a covered file: update the article in help.ts, then set checked to today.
// No imports, so scripts/help-check.mjs can load this file directly.

const T = "src/app/app/train/[workoutId]/Tracker.tsx";

export const CLIENT_HELP_COVERS: Record<string, { covers: string[]; checked: string }> = {
  "how-self-guided-works": { covers: ["src/app/app/how-it-works/page.tsx", "src/lib/self-guided.ts"], checked: "2026-12-18" },
  "how-coaching-works": { covers: ["src/app/app/checkin/page.tsx", "src/app/app/messages/page.tsx"], checked: "2026-12-18" },
  "how-the-trial-works": { covers: ["src/lib/trial.ts"], checked: "2026-12-18" },
  "weighing-in": { covers: ["src/app/app/page.tsx"], checked: "2026-12-29" },
  "add-to-home-screen": { covers: ["src/app/manifest.ts"], checked: "2026-12-18" },
  "sign-in-trouble": { covers: ["src/app/login/page.tsx"], checked: "2026-12-18" },
  "check-in-due": { covers: ["src/lib/self-guided.ts"], checked: "2026-12-18" },
  "weekly-check-in": { covers: ["src/app/app/checkin/page.tsx", "src/app/app/checkin/CheckinForm.tsx", "src/app/app/holiday/page.tsx"], checked: "2026-12-18" },
  "daily-check-in": { covers: ["src/components/home/DailyCheckinCard.tsx"], checked: "2026-12-18" },
  forms: { covers: ["src/app/app/forms/page.tsx"], checked: "2026-12-18" },
  "calories-didnt-change": { covers: ["src/lib/self-guided.ts"], checked: "2026-12-18" },
  "change-my-plan-self": { covers: ["src/components/PlanCheck.tsx"], checked: "2026-12-18" },
  "change-my-plan-coached": { covers: ["src/app/app/food/Diary.tsx"], checked: "2026-12-18" },
  streaks: { covers: ["src/app/app/page.tsx"], checked: "2026-12-29" },
  "change-an-earlier-day": { covers: ["src/app/app/history/page.tsx", "src/app/app/food/page.tsx", "src/app/app/train/page.tsx"], checked: "2026-12-18" },
  "going-on-holiday": { covers: ["src/app/app/holiday/page.tsx", "src/app/app/holiday/HolidayForm.tsx"], checked: "2026-12-18" },
  "swap-a-food": { covers: ["src/app/app/food/Diary.tsx"], checked: "2026-12-18" },
  "eating-out": { covers: ["src/app/app/food/Diary.tsx"], checked: "2026-12-18" },
  barcode: { covers: ["src/components/BarcodeScanner.tsx", "src/components/FoodPicker.tsx"], checked: "2026-12-18" },
  "logging-food-fast": { covers: ["src/components/FoodPicker.tsx", "src/app/app/food/Diary.tsx"], checked: "2026-12-18" },
  "my-recipes": { covers: ["src/app/app/food/recipes/page.tsx"], checked: "2026-12-18" },
  "logging-water": { covers: ["src/components/WaterOther.tsx"], checked: "2026-12-18" },
  "shopping-list": { covers: ["src/app/app/food/shopping/page.tsx"], checked: "2026-12-18" },
  "logging-sets": { covers: [T], checked: "2026-12-29" },
  "exercise-demos": { covers: ["src/components/DemoPlayer.tsx", "src/components/ExerciseGuide.tsx"], checked: "2026-12-18" },
  "gym-classes": { covers: ["src/app/app/train/ClassesCard.tsx"], checked: "2026-12-18" },
  "past-workouts": { covers: ["src/app/app/train/page.tsx", "src/app/app/history/page.tsx"], checked: "2026-12-18" },
  "swap-exercise": { covers: [T], checked: "2026-12-29" },
  "own-workouts": { covers: [T, "src/app/app/train/page.tsx", "src/components/ExerciseSearch.tsx"], checked: "2026-12-29" },
  "cancel-self": { covers: ["src/app/app/subscribe/page.tsx"], checked: "2026-12-18" },
  "card-self": { covers: ["src/app/app/subscribe/page.tsx"], checked: "2026-12-18" },
  "when-charged": { covers: ["src/app/app/subscribe/page.tsx", "src/lib/self-guided.ts"], checked: "2026-12-18" },
  refunds: { covers: ["src/app/terms/page.tsx"], checked: "2026-12-18" },
  "move-to-coaching": { covers: ["src/app/app/join-coaching/page.tsx"], checked: "2026-12-18" },
  "paying-coached": { covers: ["src/app/app/pay/page.tsx", "src/app/app/layout.tsx"], checked: "2026-12-29" },
  "sessions-in-person": { covers: ["src/components/home/SessionsCard.tsx"], checked: "2026-12-29" },
  "ending-coaching": { covers: ["src/app/app/pay/page.tsx"], checked: "2026-12-18" },
  "trial-ends": { covers: ["src/lib/trial.ts", "src/app/app/join-coaching/page.tsx"], checked: "2026-12-18" },
  "my-data": { covers: ["src/app/app/delete-account/page.tsx", "src/app/privacy/page.tsx"], checked: "2026-12-29" },
  injury: { covers: ["src/components/PlanCheck.tsx"], checked: "2026-12-18" },
  unwell: { covers: ["src/app/app/checkin/CheckinForm.tsx"], checked: "2026-12-18" },
  "week-ahead": { covers: ["src/app/app/food/week/WeekAhead.tsx", "src/app/app/food/week/page.tsx"], checked: "2027-01-02" },
  "logging-sprints": { covers: ["src/app/app/train/[workoutId]/Tracker.tsx", "src/lib/athlete.ts"], checked: "2027-01-02" },
};
