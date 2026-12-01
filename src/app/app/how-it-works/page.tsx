import Link from "next/link";
import { requireClientView } from "@/lib/auth";
import { RULES } from "@/lib/self-guided";

const STEPS = [
  {
    title: "Weigh in every morning",
    body: "After the loo, before food or drink, same scales. One weigh-in tells you very little, but your 7-day average tells the truth. Your review needs at least 8 a fortnight, so aim for every day and don't worry if you miss the odd one.",
  },
  {
    title: "Log your food as you go",
    body: `Everything you eat and drink, even the off-plan bits. Honest logs mean I can tell whether to change your calories or leave them. You need at least ${RULES.minFoodDays} days logged a fortnight.`,
  },
  {
    title: "Train and log your sets",
    body: "Do your sessions and log your weights and reps. If you're getting stronger, that's part of how your plan gets judged.",
  },
  {
    title: "Check in when it's due",
    body: "Your first check-in is after 7 days, to tweak anything you don't get on with. Then it's every 2 weeks: your targets update straight away, using the last 2 weeks of data. Any day suits, and we'll email you a reminder when it's due.",
  },
];

/** Self-guided: what to do each day so the fortnightly review is fair (Adam, 1 Dec 2026). Shown straight after sign-up. */
export default async function HowItWorks({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  await requireClientView();
  const fresh = (await searchParams).new === "1";
  return (
    <>
      <span className="eyebrow">{fresh ? "You're in" : "Self-guided"}</span>
      <h1>
        How this works
        <span>4 simple habits</span>
      </h1>
      <p className="muted" style={{ marginTop: -4 }}>
        Your plan adjusts itself every 2 weeks, based on what you log. The more you log, the better it gets.
      </p>
      <ol className="stack" style={{ gap: 12, listStyle: "none", padding: 0, margin: 0 }}>
        {STEPS.map((s, i) => (
          <li key={s.title} className="card stack" style={{ gap: 6 }}>
            <span className="eyebrow">Step {i + 1}</span>
            <h2 style={{ margin: 0 }}>{s.title}</h2>
            <p className="muted small" style={{ margin: 0 }}>
              {s.body}
            </p>
          </li>
        ))}
      </ol>
      <p className="muted small">Your streaks on Home show how you&apos;re doing, so you can see at a glance if you&apos;ve missed a day.</p>
      <Link href={fresh ? "/app?welcome=self" : "/app"} className="btn primary" style={{ alignSelf: "stretch", textAlign: "center" }}>
        {fresh ? "Show me my plan" : "Back to Home"}
      </Link>
    </>
  );
}
