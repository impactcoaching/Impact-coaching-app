import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCoach } from "@/lib/auth";
import { ClientTabs } from "@/components/ClientTabs";
import { createNutritionPlan, replyEatingOut, setNutritionLive, setOwnDays } from "@/app/actions/nutrition";
import { ALLERGIES, EATS, NUTRITION_STYLES } from "@/lib/options";
import { DietaryEdit } from "@/components/DietaryEdit";
import { STYLES, addDays, dayLabel, energyText, intakeAverage, isDate, pickDayType, showsKj, sum, todayIn, type DayType, type Food, type Style } from "@/lib/nutrition";
import { PlanBuilder } from "./PlanBuilder";
import { loadMealOptions, templateCandidates } from "@/lib/meal-options-server";
import { recipeCandidates } from "@/lib/meal-options";
import { loadAllRecipes, loadOwnRecipes, recipeFoods } from "@/lib/recipes-server";
import { recipePerServing, scaleRecipe, servingsText } from "@/lib/recipes";
import { IntakeAverageCard } from "@/components/IntakeAverageCard";
import { AiDraft } from "@/components/AiDraft";
import { aiEnabled } from "@/lib/ai";
import { CopiedNote, SaveAsTemplate, TemplateTools } from "@/components/TemplateTools";
import { copyTargets, templateChoices } from "@/lib/templates-server";
import { withCoach } from "@/lib/brand";
import { loggedMeals, type LoggedRow } from "@/lib/logged-plan";

type DayRow = Omit<DayType, "meals"> & {
  id: string;
  position: number;
  plan_meals: { id: string; name: string; notes: string | null; position: number; plan_meal_items: { food_id: string; grams: number; position: number }[] }[];
};

const pct = (a: number, b: number | null) => (b ? Math.round((a / b) * 100) : null);

export default async function NutritionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ drafted?: string; copied?: string; missing?: string; logged?: string; day?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, profile: me } = await requireCoach();
  const self = id === me.id;
  const { data: c } = await supabase.from("profiles").select("id, full_name, country, time_zone, status").eq("id", id).or(`role.eq.client,id.eq.${me.id}`).maybeSingle();
  if (!c) notFound();
  const first = (c.full_name ?? "").split(" ")[0] || "this client";
  const kj = showsKj(c.country);
  const today = todayIn(c.time_zone);
  // Two weeks back, for the average day; the table below shows the last 7.
  const from = addDays(today, -14);

  const [{ data: intake }, { data: plan }, { data: foods }, { data: logs }, { data: dayRows }, { data: outs }, templates, targets, { count: earlierLive }] = await Promise.all([
    supabase.from("client_intake").select("*").eq("client_id", id).maybeSingle(),
    supabase.from("nutrition_plans").select("*").eq("client_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("foods").select("*").or(`owner_id.is.null,owner_id.eq.${id}`).order("name"),
    supabase.from("food_logs").select("log_date, meal, food_id, name, grams, kcal, protein_g, carbs_g, fat_g, fibre_g, sodium_mg, eating_out").eq("client_id", id).gte("log_date", from).lte("log_date", today).order("created_at"),
    supabase.from("nutrition_days").select("log_date, day_type_id, water_ml").eq("client_id", id).gte("log_date", from).lte("log_date", today),
    supabase.from("eating_out").select("*").eq("client_id", id).order("created_at", { ascending: false }).limit(5),
    templateChoices(supabase, "nutrition"),
    copyTargets(supabase, me),
    supabase.from("nutrition_plans").select("id", { count: "exact", head: true }).eq("client_id", id).eq("is_live", true),
  ]);

  const { data: days } = plan
    ? await supabase
        .from("day_types")
        .select("*, plan_meals(id, name, notes, position, plan_meal_items(food_id, grams, position))")
        .eq("plan_id", plan.id)
        .eq("client_made", false)
        .order("position")
    : { data: null };
  // Their own days (0040 self-guided, 0053 coaching clients): in the live plan, built to Adam's targets.
  const [{ data: ownRows }, { data: ownSetting, error: ownErr }] = await Promise.all([
    supabase
      .from("day_types")
      .select("id, name, kcal, protein_g, carbs_g, fat_g, nutrition_plans!inner(is_live), plan_meals(name, position, plan_meal_items(grams, position, food:foods(name)))")
      .eq("client_id", id)
      .eq("client_made", true)
      .eq("nutrition_plans.is_live", true)
      .order("created_at"),
    supabase.from("client_settings").select("own_days").eq("client_id", id).maybeSingle(),
  ]);
  type OwnRow = { id: string; name: string; kcal: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null; plan_meals: { name: string; position: number; plan_meal_items: { grams: number; position: number; food: { name: string } | null }[] }[] };
  const ownDays = (ownRows ?? []) as unknown as OwnRow[];
  const coached = c.status === "active" || c.status === "paused";
  const ownOn = c.status === "self_guided" || (coached && !ownErr && ((ownSetting as { own_days?: boolean } | null)?.own_days ?? true));

  // Recipe library (0067): the recipes, and which meals were made from one. Both empty before the SQL is run.
  const mealIds = ((days ?? []) as unknown as DayRow[]).flatMap((d) => d.plan_meals.map((m) => m.id));
  // Plus the client's own recipes (0093), so the coach can see what they're logging.
  const [{ recipes }, { data: links }, { recipes: theirRecipes }] = await Promise.all([
    loadAllRecipes(supabase),
    mealIds.length ? supabase.from("plan_meals").select("id, recipe_id, recipe_servings").in("id", mealIds).not("recipe_id", "is", null) : Promise.resolve({ data: null }),
    loadOwnRecipes(supabase, id),
  ]);
  const theirFoods = new Map((await recipeFoods(supabase, theirRecipes)).map((f) => [f.id, f]));
  const linkOf = new Map(((links ?? []) as { id: string; recipe_id: string; recipe_servings: number | null }[]).map((l) => [l.id, l]));

  const options = await loadMealOptions(supabase, mealIds);
  const candidates = plan ? [...(await templateCandidates(supabase, (foods ?? []) as Food[])), ...recipeCandidates(recipes)] : [];
  const dayTypes: DayType[] = ((days ?? []) as unknown as DayRow[]).map(({ plan_meals, position: _p, ...d }) => {
    void _p;
    return {
      ...d,
      meals: [...plan_meals]
        .sort((a, b) => a.position - b.position)
        .map((m) => ({
          id: m.id,
          name: m.name,
          notes: m.notes,
          items: [...m.plan_meal_items].sort((a, b) => a.position - b.position).map((it) => ({ food_id: it.food_id, grams: Number(it.grams) })),
          recipe_id: linkOf.get(m.id)?.recipe_id ?? null,
          recipe_servings: linkOf.get(m.id)?.recipe_servings != null ? Number(linkOf.get(m.id)!.recipe_servings) : null,
          options: options.get(m.id) ?? [],
        })),
    };
  });

  // What they logged, meal by meal, so a meal can be filled from their diary. Plus the day a draft was made from, if it's older.
  const madeFrom = isDate(sp.logged) ? sp.logged : null;
  const { data: olderRows } =
    madeFrom && madeFrom < from ? await supabase.from("food_logs").select("log_date, meal, food_id, name, grams, kcal, eating_out").eq("client_id", id).eq("log_date", madeFrom).order("created_at") : { data: null };
  const loggedRows = [...(olderRows ?? []), ...(logs ?? [])] as LoggedRow[];
  // The food list stops at the database's row limit, so fetch any food that's logged or planned but not in it.
  const known = new Set(((foods ?? []) as Food[]).map((f) => f.id));
  const wanted = [...new Set([...loggedRows.map((r) => r.food_id), ...dayTypes.flatMap((d) => d.meals.flatMap((m) => m.items.map((i) => i.food_id)))])].filter((x): x is string => !!x && !known.has(x));
  const allFoods = [...((foods ?? []) as Food[])];
  if (plan) for (let i = 0; i < wanted.length; i += 150) allFoods.push(...(((await supabase.from("foods").select("*").in("id", wanted.slice(i, i + 150))).data ?? []) as Food[]));
  const allIds = new Set(allFoods.map((f) => f.id));
  const logged = plan ? loggedMeals(loggedRows, (fid) => allIds.has(fid)) : [];
  // A meal with nothing in it can't go live (e.g. a logged meal that was eaten out).
  const emptyMeals = plan && !plan.is_live && plan.style === "plan" ? dayTypes.flatMap((d) => d.meals.filter((m) => !m.items.length && !m.notes?.trim()).map((m) => `${m.name} (${d.name})`)) : [];

  // Signed links for menu photos (valid for an hour).
  const paths = (outs ?? []).map((o) => o.photo_path).filter((p): p is string => !!p);
  const signed: Record<string, string> = {};
  if (paths.length) {
    const { data } = await supabase.storage.from("menu-photos").createSignedUrls(paths, 3600);
    data?.forEach((d) => {
      if (d.path && d.signedUrl) signed[d.path] = d.signedUrl;
    });
  }

  const average = intakeAverage(logs ?? [], today, 14);
  // How often they followed one of their own days over the last 14 days (the rest is Adam's plan).
  const ownIds = new Set(ownDays.map((d) => d.id));
  const ownStats = { own: ((dayRows ?? []) as { day_type_id: string | null }[]).filter((r) => r.day_type_id && ownIds.has(r.day_type_id)).length };
  // Latest weigh-in, or the weight they gave at sign-up, for protein per kg.
  const { data: lastWeigh } = await supabase.from("weight_logs").select("weight_kg").eq("client_id", id).order("log_date", { ascending: false }).limit(1).maybeSingle();
  const startKg = lastWeigh?.weight_kg != null ? Number(lastWeigh.weight_kg) : intake?.start_weight_kg != null ? Number(intake.start_weight_kg) : null;
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, -i));
  const intakeStyle = NUTRITION_STYLES.find((s) => s.value === intake?.nutrition_style);
  const defaultStyle: Style = intake?.nutrition_style === "plan" ? "plan" : intake?.nutrition_style === "portions" ? "portions" : "macros";

  return (
    <>
      <Link href="/coach/clients" className="small">
        ← All clients
      </Link>
      <h1>{c.full_name || "Client"}</h1>
      <ClientTabs id={c.id} active="nutrition" self={self} />

      {intake ? (
        <p className="muted small" style={{ margin: 0 }}>
          At sign-up {first} asked for: <b>{intakeStyle ? withCoach(intakeStyle.label, "you") : "no preference"}</b>
          {intake.eats && intake.eats !== "everything" ? (
            <>
              {" "}
              · Eats: <b>{EATS.find((e) => e.value === intake.eats)?.label}</b>
            </>
          ) : null}
          {intake.allergies?.length ? (
            <>
              {" "}
              · Allergies: <b>{(intake.allergies as string[]).map((a) => ALLERGIES.find((x) => x.value === a)?.label ?? a).join(", ")}</b>
            </>
          ) : null}
          {intake.dietary_needs ? (
            <>
              {" "}
              · Dietary needs: <b>{intake.dietary_needs}</b>
            </>
          ) : null}
        </p>
      ) : null}
      {intake ? (
        <DietaryEdit clientId={c.id} eats={(intake.eats as string | null) ?? null} allergies={(intake.allergies as string[] | null) ?? []} other={intake.dietary_needs ?? null} />
      ) : null}

      <IntakeAverageCard a={average} first={first} kj={kj} weightKg={startKg && startKg > 0 ? startKg : null} hasPlan={!!plan?.is_live} />

      {sp.drafted ? <p className="alert ok small" style={{ margin: 0 }}>AI draft ready below. Check the targets and any meals, set sodium and water if you use them, then make it live.</p> : null}
      {madeFrom && plan && !plan.is_live ? <p className="alert ok small" style={{ margin: 0 }}>Draft made from what {first} logged on {new Date(`${madeFrom}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}. Adjust it below, then make it live.</p> : null}
      <CopiedNote name={sp.copied} missing={sp.missing} what="nutrition plan" />
      <AiDraft kind="nutrition" clientId={c.id} first={first} style={(plan?.style as Style | undefined) ?? defaultStyle} aiOn={aiEnabled()} />
      <TemplateTools kind="nutrition" clientId={c.id} planId={plan?.id ?? null} first={first} templates={templates} targets={targets} open={!plan && !!templates?.length} />

      {!plan ? (
        <div className="card">
          <h2>No nutrition plan yet</h2>
          <p className="muted" style={{ margin: 0 }}>
            Start one with a training day and a rest day. {first} won&apos;t see it until you make it live. They can still log food in the meantime.
          </p>
          <form action={createNutritionPlan} className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <input type="hidden" name="client_id" value={c.id} />
            <select name="style" className="ctl" defaultValue={defaultStyle} style={{ maxWidth: 260 }} aria-label="Plan style">
              {(Object.keys(STYLES) as Style[]).map((s) => (
                <option key={s} value={s}>
                  {STYLES[s].label}
                </option>
              ))}
            </select>
            <button className="btn primary">Start a nutrition plan</button>
          </form>
        </div>
      ) : (
        <>
          <div className="card">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <div>
                <span className="eyebrow">{plan.is_live ? `Live: ${first} can see this` : `Draft: ${first} can't see this yet`}</span>
                <h2>{STYLES[plan.style as Style].label}</h2>
                {!plan.is_live && earlierLive ? <p className="muted small" style={{ margin: "4px 0 0" }}>{first} keeps their earlier plan until you make this one live.</p> : null}
              </div>
              <form action={setNutritionLive}>
                <input type="hidden" name="plan_id" value={plan.id} />
                <input type="hidden" name="live" value={plan.is_live ? "false" : "true"} />
                <button className={`btn${plan.is_live ? "" : " primary"}`} disabled={emptyMeals.length > 0}>{plan.is_live ? "Hide from client" : `Make live for ${first}`}</button>
              </form>
            </div>
            {emptyMeals.length ? <span className="warnline">Nothing in {emptyMeals.join(", ")} yet. Add some food or remove the meal and save, then you can make this live.</span> : null}
            {templates !== null ? (
              <div className="row" style={{ justifyContent: "flex-end" }}>
                <SaveAsTemplate kind="nutrition" clientId={c.id} planId={plan.id} />
              </div>
            ) : null}
            <p className="muted small" style={{ margin: 0 }}>
              Sodium and water targets are yours to set. The app never suggests changes to them.
            </p>
          </div>
          <PlanBuilder
            key={plan.updated_at}
            planId={plan.id}
            initialStyle={plan.style as Style}
            initialNotes={plan.notes}
            initialDays={dayTypes}
            foods={allFoods}
            logged={logged}
            from={madeFrom && !plan.is_live ? { date: madeFrom, day: Number(sp.day) || 0 } : null}
            candidates={candidates}
            rules={{ eats: intake?.eats ?? null, dietaryNeeds: intake?.dietary_needs ?? null, allergies: (intake?.allergies as string[] | null) ?? [], country: c.country }}
            clientFirst={first}
            country={c.country}
            kj={kj}
            recipes={recipes}
          />
        </>
      )}

      {coached || ownDays.length ? (
        <div className="card" style={{ gap: 8 }}>
          {coached && !self ? (
            <form action={setOwnDays} className="row" style={{ justifyContent: "space-between", gap: 10 }}>
              <input type="hidden" name="client_id" value={c.id} />
              <input type="hidden" name="on" value={ownOn ? "0" : "1"} />
              <span>
                <b>Let them build their own days</b>
                <span className="muted small" style={{ display: "block" }}>
                  {ownErr ? "Run 0053_own_days_coached.sql in Supabase to switch this on." : ownOn ? "On. They build days to your targets, alongside your plan." : "Off. Your plan only."}
                </span>
              </span>
              {ownErr ? null : <button className={`btn small${ownOn ? "" : " primary"}`}>{ownOn ? "Turn off" : "Turn on"}</button>}
            </form>
          ) : null}
          {ownDays.length ? (
            <>
              <span className="eyebrow">Their own days</span>
              {ownDays.map((d) => (
                <details key={d.id}>
                  <summary className="row" style={{ justifyContent: "space-between", cursor: "pointer" }}>
                    <span>
                      <b>{d.name}</b>
                      <span className="muted small num" style={{ display: "block" }}>
                        {(d.kcal ?? 0).toLocaleString("en-GB")} kcal · {d.protein_g ?? "–"}P · {d.carbs_g ?? "–"}C · {d.fat_g ?? "–"}F
                      </span>
                    </span>
                    <span className="chip">View</span>
                  </summary>
                  <div className="stack small" style={{ gap: 4, paddingTop: 6 }}>
                    {[...d.plan_meals]
                      .sort((a, b) => a.position - b.position)
                      .filter((m) => m.plan_meal_items.length)
                      .map((m, i) => (
                        <span key={i}>
                          <b>{m.name}</b>
                          <span className="muted">
                            {" "}
                            ·{" "}
                            {[...m.plan_meal_items]
                              .sort((a, b) => a.position - b.position)
                              .map((it) => `${it.food?.name ?? "Food"} ${Math.round(Number(it.grams))}g`)
                              .join(", ")}
                          </span>
                        </span>
                      ))}
                  </div>
                </details>
              ))}
              <span className="muted small">
                Last 14 days: one of their own days on {ownStats.own} day{ownStats.own === 1 ? "" : "s"}, your plan the rest
              </span>
            </>
          ) : null}
        </div>
      ) : null}

      <div className="card" style={{ gap: 8 }}>
          <span className="eyebrow">Their own recipes</span>
          {!theirRecipes.length ? <span className="muted small">None yet. Recipes {first} makes under Food, then My recipes, show here.</span> : null}
          {theirRecipes.map((r) => {
            const t = recipePerServing(r, theirFoods);
            return (
              <details key={r.id}>
                <summary className="row" style={{ justifyContent: "space-between", cursor: "pointer" }}>
                  <span>
                    <b>{r.title}</b>
                    <span className="muted small num" style={{ display: "block" }}>
                      Per serving {Math.round(t.kcal).toLocaleString("en-GB")} kcal · {Math.round(t.protein_g)}P · {Math.round(t.carbs_g)}C · {Math.round(t.fat_g)}F · makes {servingsText(r.serves)}
                    </span>
                  </span>
                  <span className="chip">View</span>
                </summary>
                <div className="stack small" style={{ gap: 4, paddingTop: 6 }}>
                  <span className="muted">
                    Whole recipe:{" "}
                    {scaleRecipe(r, r.serves)
                      .map((it) => `${theirFoods.get(it.food_id)?.name ?? "Food"} ${it.grams}g`)
                      .join(", ") || "no ingredients yet"}
                  </span>
                  {r.method ? <span style={{ whiteSpace: "pre-line" }}>{r.method}</span> : null}
                </div>
              </details>
            );
          })}
        </div>

      <div className="card">
        <h2>Eating out</h2>
        {outs?.length ? (
          <p className="muted small" style={{ margin: 0 }}>
            Menus {first} snapped for help choosing. They got instant picks, so there&apos;s no need to reply. Add a note if you want them to see it on their Food page.
          </p>
        ) : null}
        {!outs?.length ? (
          <p className="muted" style={{ margin: 0 }}>
            When {first} snaps a menu for help choosing, it shows here with what was left of their day.
          </p>
        ) : (
          outs.map((o) => {
            const r = o.remaining as { kcal?: number; protein_g?: number; carbs_g?: number; fat_g?: number };
            return (
              <div key={o.id} className="bx">
                <div className="bx-head">
                  <span className="muted small">
                    {new Date(o.created_at).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: c.time_zone || "Europe/London" })}
                    {` (${first}'s time)`}
                  </span>
                  {o.coach_reply ? <span className="chip">Note added</span> : null}
                </div>
                {r.kcal != null ? (
                  <span className="small">
                    Left for the day: <b>{energyText(r.kcal, kj)}</b> · P {r.protein_g ?? "?"} g · C {r.carbs_g ?? "?"} g · F {r.fat_g ?? "?"} g
                  </span>
                ) : null}
                {o.note ? <p className="small" style={{ margin: 0 }}>“{o.note}”</p> : null}
                {o.photo_path && signed[o.photo_path] ? (
                  <a href={signed[o.photo_path]} target="_blank" rel="noopener">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={signed[o.photo_path]} alt="Menu photo" className="menuimg" />
                  </a>
                ) : null}
                {o.coach_reply ? (
                  <p className="alert ok small" style={{ margin: 0 }}>
                    Your note: {o.coach_reply}
                  </p>
                ) : (
                  <form action={replyEatingOut} className="stack" style={{ gap: 8 }}>
                    <input type="hidden" name="id" value={o.id} />
                    <textarea name="reply" className="ctl" rows={2} required placeholder="Optional, e.g. Good pick. Next time try swapping chips for extra veg." />
                    <button className="btn" style={{ alignSelf: "flex-start" }}>
                      Add note
                    </button>
                  </form>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="card">
        <h2>Last 7 days</h2>
        <div className="tbl-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Day</th>
                <th>Energy</th>
                <th>Protein</th>
                <th>Carbs</th>
                <th>Fat</th>
                <th>Sodium</th>
                <th>Water</th>
              </tr>
            </thead>
            <tbody>
              {week.map((dte) => {
                const rows = (logs ?? []).filter((l) => l.log_date === dte);
                const t = sum(rows);
                const nd = (dayRows ?? []).find((x) => x.log_date === dte);
                const dt = pickDayType(dayTypes, dte, nd?.day_type_id, (plan?.created_at as string | undefined)?.slice(0, 10));
                const cell = (v: number, target: number | null | undefined, unit: string) => (
                  <td className="num">
                    {rows.length || unit === "L" ? `${v}${unit === "L" ? "" : ` ${unit}`}` : "–"}
                    {target && (rows.length || unit === "L") ? <span className="muted small"> / {target}{unit === "L" ? " L" : ""} ({pct(v, target)}%)</span> : null}
                  </td>
                );
                return (
                  <tr key={dte}>
                    <td>
                      {dayLabel(dte, today)}
                      {dt ? <div className="muted small">{dt.name}</div> : null}
                      {rows.some((r) => r.eating_out) ? <div className="muted small">Ate out</div> : null}
                    </td>
                    {cell(t.kcal, dt?.kcal, "kcal")}
                    {cell(t.protein_g, dt?.protein_g, "g")}
                    {cell(t.carbs_g, dt?.carbs_g, "g")}
                    {cell(t.fat_g, dt?.fat_g, "g")}
                    {cell(t.sodium_mg, dt?.sodium_mg, "mg")}
                    {cell((nd?.water_ml ?? 0) / 1000, dt?.water_ml ? dt.water_ml / 1000 : null, "L")}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
