import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClientView } from "@/lib/auth";
import { loadFeatures } from "@/lib/features-server";
import type { Features } from "@/lib/features";
import { loadHome } from "@/lib/home-server";
import { GUIDES, guideHref, jobsFor, type GuideSlug } from "@/lib/new-client-guide";
import { hasGuide, loadFirstWeek } from "@/lib/new-client-guide-server";
import { FirstWeekJobs } from "@/components/guide/FirstWeek";
import { WeightGuide } from "@/components/guide/WeightGuide";
import { FlavourMixes } from "@/components/guide/FlavourMixes";

const HEADS: Record<GuideSlug, [string, string]> = {
  "first-week": ["Your", "first week"],
  weights: ["What weight", "should I use?"],
  "your-workout": ["Reading", "your workout"],
  "logging-food": ["Weighing and", "logging food"],
  flavour: ["Spices, sauces", "and drinks"],
  "first-check-in": ["Your first", "check-in"],
};

export default async function GuideArticle({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { supabase, user, profile, readOnly } = await requireClientView();
  if (!(await hasGuide(profile))) notFound();
  const f = await loadFeatures(supabase, user.id);
  const list = GUIDES.filter((g) => !g.needs || f[g.needs]);
  const at = list.findIndex((g) => g.slug === slug);
  if (at < 0) notFound();
  const guide = list[at];
  const next = list[at + 1];
  let jobs = null;
  if (guide.slug === "first-week") {
    const [done, h] = await Promise.all([loadFirstWeek(supabase, profile), loadHome(supabase, profile)]);
    // Once they're not new any more the page still reads well, without the list.
    if (done) jobs = jobsFor(f, h.weighIns === "daily", done);
  }
  const [a, b] = HEADS[guide.slug];
  return (
    <>
      <Link href={guideHref()} className="small">
        ← New client guide
      </Link>
      <h1>
        {a}
        <span>{b}</span>
      </h1>
      <div className="guide">
        {guide.slug === "first-week" ? (
          <FirstWeek f={f}>{jobs ? <FirstWeekJobs jobs={jobs} clientId={user.id} readOnly={readOnly} /> : null}</FirstWeek>
        ) : guide.slug === "weights" ? (
          <WeightGuide videos={f.videos} />
        ) : guide.slug === "your-workout" ? (
          <YourWorkout f={f} />
        ) : guide.slug === "logging-food" ? (
          <LoggingFood f={f} />
        ) : guide.slug === "flavour" ? (
          <Flavour f={f} />
        ) : (
          <FirstCheckin />
        )}
      </div>
      {next ? (
        <div className="help-list">
          <Link href={guideHref(next.slug)}>
            <span>
              <small>Next</small>
              <b>{next.title}</b>
            </span>
            <span aria-hidden>›</span>
          </Link>
        </div>
      ) : (
        <Link href="/app" className="btn primary block">
          Back to Home
        </Link>
      )}
    </>
  );
}

function FirstWeek({ f, children }: { f: Features; children: React.ReactNode }) {
  return (
    <>
      <p>You don&apos;t need to learn the whole app. Get these basics going and you&apos;re off to a great start.</p>
      {children}
      <div className="card">
        <h2>Most days</h2>
        <ul>
          <li>Weigh in when you get up.</li>
          {f.food ? <li>Eat to your plan and log it as you go.</li> : null}
          {f.train ? <li>Do your workout if there&apos;s one on today.</li> : null}
        </ul>
      </div>
      <div className="card">
        <h2>Ignore for now</h2>
        <p>
          {[f.food ? "recipes" : null, f.food && f.shopping ? "shopping list" : null, f.food ? "saved meals" : null, f.history ? "history" : null].filter(Boolean).length
            ? `${cap([f.food ? "recipes" : null, f.food && f.shopping ? "shopping list" : null, f.food ? "saved meals" : null, f.history ? "history" : null].filter(Boolean).join(", "))}. They're handy, but they can wait until the basics feel easy.`
            : "Anything you're not sure about. It can wait until the basics feel easy."}
        </p>
      </div>
      <div className="card">
        <h2>Missed a day?</h2>
        <p>It happens. Pick up at the next meal or the next workout. Don&apos;t cut food or double up on training to make up for it.</p>
      </div>
    </>
  );
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function YourWorkout({ f }: { f: Features }) {
  const words: [string, string][] = [
    ["Reps", "How many times you lift it in one go."],
    ["Set", "One group of reps, then you rest."],
    ["W1, W2", "Lighter build-up sets. They get you ready and don't count as working sets."],
    ["RIR", "Reps in reserve: how many more you could have done. 2 RIR means you stop with 2 left. 0 RIR means you couldn't do another."],
    ["RPE", "The same idea out of 10. RPE 8 is about 2 left. RPE 10 is nothing left."],
    ["Tempo", "Seconds for each part. 3-1-1-0 is 3 down, 1 pause at the bottom, 1 up, no pause at the top."],
    ["Rest", "The timer starts when you tick a set. Take all of it on the big lifts."],
  ];
  if (f.intensifiers) words.push(["⚡", "Something extra on that set, like a drop set. Tap it and it tells you what to do."]);
  return (
    <>
      <div className="card guide-hot">
        <p className="muted small">Example</p>
        <p>
          <b>3 × 8–12 @ 2 RIR · tempo 3-1-1-0 · rest 2:00</b>
        </p>
        <p>3 sets of 8 to 12 reps. Stop when you could do 2 more. Rest 2 minutes between sets.</p>
      </div>
      <div className="card">
        <dl className="guide-words">
          {words.map(([w, m]) => (
            <div key={w}>
              <dt>{w}</dt>
              <dd>{m}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="card">
        <h2>Not sure how to do it?</h2>
        <p>
          Tap ▶ Demo where there&apos;s a video, or the small &ldquo;i&rdquo; by the name for a how-to.
          {f.swap ? " If the kit's taken, tap ⇄ Swap exercise." : ""}
          {f.videos ? " You can film a set and send it to me too." : ""}
        </p>
      </div>
    </>
  );
}

function LoggingFood({ f }: { f: Features }) {
  return (
    <>
      <div className="card guide-hot">
        <p>
          <b>Weigh it raw or dry, before you cook it.</b>
        </p>
        <p>Meal plans use raw weights for meat, fish, rice, pasta and oats. Food gains or loses water as it cooks, so cooked weights don&apos;t match.</p>
      </div>
      <div className="card">
        <h2>The quick way</h2>
        <ul>
          <li>
            <b>Ate the meal as planned?</b> Tap Ate this.
          </li>
          <li>
            <b>Changed one thing?</b> Tap Swap and the amount is worked out for you.
          </li>
          <li>
            <b>Had something else?</b> Tap Had my own, then search or scan the barcode.
          </li>
          <li>
            <b>Same breakfast again?</b> Tap Same as yesterday.
          </li>
        </ul>
        <p className="muted small">No set meals on your plan? Just add what you eat to your diary and aim for your targets.</p>
      </div>
      <div className="card">
        <h2>Easy to miss</h2>
        <ul>
          <li>
            <b>Cooking oil and butter.</b> A tablespoon of oil is about 120 kcal. Weigh it, or use a spray.
          </li>
          <li>
            <b>Milk in tea and coffee.</b> It adds up if you have a few.
          </li>
          <li>
            <b>Bites, tastes and leftovers.</b> Log them if they&apos;re regular.
          </li>
        </ul>
      </div>
      <div className="card">
        <h2>Cooking for the family?</h2>
        <p>Weigh your own portion raw and cook it alongside. If it&apos;s all in one pot, make it in My recipes, say how many portions, and log yours.</p>
      </div>
      <div className="card">
        <h2>Eating out</h2>
        <p>{f.eatout ? "Tap Get help choosing and take a photo of the menu. Or pick" : "Pick"} a protein, some veg and a carb, and enjoy it. One meal won&apos;t undo your week.</p>
      </div>
      <div className="card">
        <h2>Went off plan?</h2>
        <p>Log it anyway. I&apos;m not marking you. Honest logs help me change the right thing.</p>
      </div>
    </>
  );
}

/** Rough kcal in a level tablespoon (15 g), from the app's own food list and pack labels, rounded to 5. */
const FATTY: [string, number][] = [
  ["Olive oil", 120],
  ["Mayonnaise", 105],
  ["Pesto", 65],
  ["Light mayonnaise", 45],
];
const SUGARY: [string, number][] = [
  ["Honey", 50],
  ["Sweet chilli sauce", 30],
  ["BBQ sauce", 25],
  ["Tomato ketchup", 15],
];

function Kcals({ rows }: { rows: [string, number][] }) {
  return (
    <dl className="guide-rows">
      {rows.map(([n, k]) => (
        <div key={n}>
          <dt>{n}</dt>
          <dd className="num">{k} kcal</dd>
        </div>
      ))}
    </dl>
  );
}

function Flavour({ f }: { f: Features }) {
  return (
    <>
      <div className="card guide-hot">
        <p>
          <b>Plain chicken and rice isn&apos;t the plan.</b> Season your food. You&apos;re far more likely to stick to it if it tastes good.
        </p>
      </div>
      <div className="card">
        <h2>Use freely, no need to log</h2>
        <ul>
          <li>Herbs, spices, pepper, garlic, ginger and chilli</li>
          <li>Lemon juice, lime juice and vinegar</li>
          <li>Hot sauce, a teaspoon of mustard or a splash of soy sauce</li>
          <li>Seasoning mixes with no added sugar or oil</li>
        </ul>
      </div>
      <div className="card">
        <h2>Log these</h2>
        <p>
          Sauces high in <b>fat or sugar</b> make the biggest difference, so always log them. Rough calories in a level tablespoon:
        </p>
        <h3>Higher fat</h3>
        <Kcals rows={FATTY} />
        <h3>Sugary</h3>
        <Kcals rows={SUGARY} />
        <p className="muted small">Creamy dressings, aioli, hoisin and syrups count too. Brands vary, so scan the bottle if you can, and weigh it if you have a lot.</p>
      </div>
      <FlavourMixes />
      <div className="card">
        <h2>Drinks</h2>
        <ul>
          <li>
            <b>No need to log:</b> water, black tea and coffee, herbal tea, sugar-free squash, diet fizzy drinks.
          </li>
          <li>
            <b>Log:</b> milk, lattes, juice, smoothies, full-sugar drinks and alcohol.
          </li>
        </ul>
      </div>
      <div className="card">
        <h2>A word on salt</h2>
        <p>
          Soy sauce, stock cubes and some seasoning mixes are salty. The NHS advice is no more than 6 g of salt a day, about a level teaspoon, including what&apos;s already in your food.
        </p>
        {f.peak ? (
          <p>
            <b>In peak week?</b> Ignore this page and follow your peak week plan exactly, sauces and seasoning included.
          </p>
        ) : null}
      </div>
    </>
  );
}

function FirstCheckin() {
  return (
    <>
      <div className="card guide-hot">
        <p>
          <b>Be honest, not perfect.</b> A rough week told properly helps me far more than a good one made up.
        </p>
      </div>
      <div className="card">
        <h2>Before you start</h2>
        <ul>
          <li>Weigh in that morning.</li>
          <li>Sending photos? Same spot, same light, same time of day.</li>
          <li>Have a quick think about what was hard.</li>
        </ul>
      </div>
      <div className="card">
        <h2>Worth telling me</h2>
        <ul>
          <li>Exercises that didn&apos;t feel right, or you couldn&apos;t find the kit for</li>
          <li>Meals you didn&apos;t enjoy, or that were too much or too little</li>
          <li>Sleep, stress, shifts, or anything coming up</li>
        </ul>
      </div>
      <div className="card">
        <h2>Weight up this week?</h2>
        <p>Don&apos;t panic. New training, more carbs, salt, sleep and your cycle, if you have one, can all move it. I look at the average over time, not one morning.</p>
      </div>
      <div className="card">
        <h2>What happens next</h2>
        <p>I read it, reply, often with a video, and change your plan if it needs it.</p>
      </div>
    </>
  );
}
