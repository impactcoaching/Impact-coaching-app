"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireCoach } from "@/lib/auth";
import { addDays, todayIn } from "@/lib/nutrition";
import { stageBasics } from "@/lib/stage-server";
import { applyRoadmap, latestWeight } from "@/lib/roadmap-server";
import { PHASE_KINDS, daysBetween, followOn, kindLabel, kindWeeks, type Phase, type PhaseKind } from "@/lib/roadmap";

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const optDate = z.union([date, z.literal("")]).optional().transform((v) => v || null);
const optId = z.union([uuid, z.literal("")]).optional().transform((v) => v || null);
const KINDS = PHASE_KINDS.map((k) => k.value) as [PhaseKind, ...PhaseKind[]];
const MODULES = ["general", "fat_loss", "off_season", "prep_female", "prep_male"] as const;

const page = (clientId: string) => `/coach/clients/${clientId}/roadmap`;
function done(clientId: string, flag?: string): never {
  revalidatePath(page(clientId));
  revalidatePath(`/coach/clients/${clientId}`);
  revalidatePath("/app");
  revalidatePath("/app/roadmap");
  redirect(flag ? `${page(clientId)}?rm=${flag}` : page(clientId));
}

async function clientOf(supabase: Awaited<ReturnType<typeof requireCoach>>["supabase"], id: string) {
  const { data } = await supabase.from("profiles").select("id, time_zone").eq("id", id).maybeSingle();
  return data as { id: string; time_zone: string | null } | null;
}

/** Show or hide the roadmap for this client. */
export async function setRoadmapOn(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.parse(form.get("client_id"));
  const on = form.get("on") === "true";
  const { error } = await supabase.from("client_settings").upsert({ client_id: id, roadmap_on: on }, { onConflict: "client_id" });
  done(id, error ? "sql" : undefined);
}

/** A sensible start date for a new phase: after the last one, or around the show for peak week and reverse diet. */
function defaultStart(kind: PhaseKind, last: Pick<Phase, "kind" | "starts_on" | "length_weeks"> | null, today: string, show: string | null) {
  if (show && kind === "peak") return addDays(show, -6);
  if (show && kind === "reverse") return addDays(show, 1);
  if (!last) return today;
  const after = followOn(last);
  return after < today ? today : after;
}

/** All of a client's phases, with their set lengths when 0091 has been run. */
async function phasesOf(supabase: Awaited<ReturnType<typeof requireCoach>>["supabase"], id: string) {
  const cols = "id, kind, starts_on, switched_at";
  const r = await supabase.from("roadmap_phases").select(`${cols}, length_weeks`).eq("client_id", id).order("starts_on");
  if (!r.error) return { lengths: true, phases: (r.data ?? []) as Pick<Phase, "id" | "kind" | "starts_on" | "switched_at" | "length_weeks">[] };
  const { data } = await supabase.from("roadmap_phases").select(cols).eq("client_id", id).order("starts_on");
  return { lengths: false, phases: (data ?? []) as Pick<Phase, "id" | "kind" | "starts_on" | "switched_at" | "length_weeks">[] };
}

/**
 * Add a phase. With a start date, it starts then; without, straight after the last one.
 * The phase before it then ends the day before, as every phase runs until the next one starts.
 */
export async function addPhase(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.parse(form.get("client_id"));
  const kind = z.enum(KINDS).parse(form.get("kind"));
  const picked = optDate.safeParse(form.get("starts_on") ?? "");
  if (!picked.success) done(id, "check");
  const c = await clientOf(supabase, id);
  if (!c) done(id);
  const today = todayIn(c.time_zone);
  const [{ phases }, { showDate }] = await Promise.all([phasesOf(supabase, id), stageBasics(supabase, id)]);
  const last = phases.length ? phases[phases.length - 1] : null;
  const starts_on = picked.data ?? defaultStart(kind, last, today, showDate);
  if (phases.some((p) => p.starts_on === starts_on)) done(id, "clash");
  const { data, error } = await supabase.from("roadmap_phases").insert({ client_id: id, kind, name: kindLabel(kind), starts_on, switched_at: starts_on <= today ? new Date().toISOString() : null }).select("id").single();
  if (error || !data) done(id, "sql");
  revalidatePath(page(id));
  revalidatePath(`/coach/clients/${id}`);
  revalidatePath("/app");
  revalidatePath("/app/roadmap");
  redirect(`${page(id)}?open=${data.id}#p-${data.id}`);
}

const phaseSchema = z.object({
  id: uuid,
  name: z.string().trim().min(1).max(60),
  starts_on: date,
  programme_id: optId,
  nutrition_plan_id: optId,
  checkin_module: z.union([z.enum(MODULES), z.literal("")]).optional().transform((v) => v || null),
  note: z.string().trim().max(1000).optional().transform((v) => v || null),
  auto_switch: z.boolean(),
  weeks: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? Number(v) : null))
    .refine((v) => v == null || (Number.isInteger(v) && v >= 1 && v <= 104)),
  weeks_was: z.string().optional(),
});

export async function savePhase(form: FormData) {
  const { supabase } = await requireCoach();
  const clientId = uuid.parse(form.get("client_id"));
  const d = phaseSchema.safeParse({
    id: form.get("id"),
    name: form.get("name") ?? "",
    starts_on: form.get("starts_on") ?? "",
    programme_id: form.get("programme_id") ?? "",
    nutrition_plan_id: form.get("nutrition_plan_id") ?? "",
    checkin_module: form.get("checkin_module") ?? "",
    note: form.get("note") ?? "",
    auto_switch: form.get("auto_switch") === "on",
    weeks: form.get("weeks") ?? "",
    weeks_was: form.get("weeks_was") ?? "",
  });
  if (!d.success) done(clientId, "check");
  const c = await clientOf(supabase, clientId);
  const today = todayIn(c?.time_zone ?? null);
  const { data: before } = await supabase.from("roadmap_phases").select("starts_on, programme_id, nutrition_plan_id, checkin_module, auto_switch").eq("id", d.data.id).eq("client_id", clientId).maybeSingle();
  if (!before) done(clientId);
  // Changed what goes live, or when: switch again (once) when it starts, or now if it already has.
  const changed =
    before.starts_on !== d.data.starts_on ||
    before.programme_id !== d.data.programme_id ||
    before.nutrition_plan_id !== d.data.nutrition_plan_id ||
    before.checkin_module !== d.data.checkin_module ||
    (!before.auto_switch && d.data.auto_switch);
  const { id, weeks, weeks_was, ...rest } = d.data;
  const { lengths, phases } = await phasesOf(supabase, clientId);
  if (phases.some((p) => p.id !== id && p.starts_on === rest.starts_on)) done(clientId, "clash");
  const { error } = await supabase.from("roadmap_phases").update({ ...rest, ...(changed ? { switched_at: null } : {}) }).eq("id", id);
  if (error) done(clientId, "sql");

  // Length. Only acted on when the box changed, so saving a name never nudges dates.
  let moved = false;
  if (String(weeks ?? "") !== (weeks_was ?? "")) {
    const later = phases.filter((p) => p.id !== id && p.starts_on > before.starts_on);
    if (!later.length) {
      // The last phase: its own length (blank = no end date yet).
      if (!lengths) done(clientId, "len");
      const { error: e } = await supabase.from("roadmap_phases").update({ length_weeks: weeks }).eq("id", id);
      if (e) done(clientId, "len");
    } else if (weeks) {
      // Any other phase ends where the next starts, so move the ones after it along to fit.
      const shift = daysBetween(later[0].starts_on, addDays(rest.starts_on, weeks * 7));
      if (shift) {
        // Move the furthest first when pushing back, nearest first when pulling forward, so dates never pass each other.
        const order = shift > 0 ? [...later].reverse() : later;
        for (const p of order) {
          const to = addDays(p.starts_on, shift);
          // Not started before, or not started now: let it switch over (once) when it does.
          const reset = p.starts_on > today || to > today;
          await supabase
            .from("roadmap_phases")
            .update({ starts_on: to, ...(reset ? { switched_at: null } : {}) })
            .eq("id", p.id)
            .eq("client_id", clientId);
        }
        moved = true;
      }
    }
  }
  if (changed || moved) await applyRoadmap(clientId, c?.time_zone ?? null);
  done(clientId);
}

export async function deletePhase(form: FormData) {
  const { supabase } = await requireCoach();
  const clientId = uuid.parse(form.get("client_id"));
  await supabase.from("roadmap_phases").delete().eq("id", uuid.parse(form.get("id"))).eq("client_id", clientId);
  done(clientId);
}

/** Fill an empty roadmap with a starting shape Adam can then change. */
export async function quickStart(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.parse(form.get("client_id"));
  const shape = z.enum(["competitor", "lifestyle"]).parse(form.get("shape"));
  const c = await clientOf(supabase, id);
  if (!c) done(id);
  const today = todayIn(c.time_zone);
  const { count } = await supabase.from("roadmap_phases").select("id", { count: "exact", head: true }).eq("client_id", id);
  if (count) done(id);
  const rows: { kind: PhaseKind; starts_on: string }[] = [];
  let showDay: string | null = null;
  if (shape === "lifestyle") {
    let d = today;
    for (const kind of ["fat_loss", "diet_break", "fat_loss", "maintenance"] as PhaseKind[]) {
      rows.push({ kind, starts_on: d });
      d = addDays(d, kindWeeks(kind) * 7);
    }
  } else {
    const { showDate } = await stageBasics(supabase, id);
    showDay = showDate && showDate > addDays(today, 7) ? showDate : null;
    if (showDay) {
      const peak = addDays(showDay, -6);
      const prep = addDays(peak, -kindWeeks("prep") * 7);
      if (prep > today) rows.push({ kind: "offseason", starts_on: today });
      rows.push({ kind: "prep", starts_on: prep > today ? prep : today });
      rows.push({ kind: "peak", starts_on: peak });
      rows.push({ kind: "reverse", starts_on: addDays(showDay, 1) });
    } else {
      let d = today;
      for (const kind of ["offseason", "prep", "peak", "reverse"] as PhaseKind[]) {
        rows.push({ kind, starts_on: d });
        d = addDays(d, kindWeeks(kind) * 7);
      }
    }
  }
  // Phases that have already started don't switch anything: nothing is linked yet anyway.
  const { error } = await supabase
    .from("roadmap_phases")
    .insert(rows.map((r) => ({ client_id: id, kind: r.kind, name: kindLabel(r.kind), starts_on: r.starts_on, switched_at: r.starts_on <= today ? new Date().toISOString() : null })));
  if (error) done(id, "sql");
  if (showDay) await supabase.from("roadmap_milestones").insert({ client_id: id, title: "Show day", due_on: showDay });
  done(id);
}

const msSchema = z.object({
  title: z.string().trim().min(1).max(120),
  due_on: optDate,
  target_kg: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? Number(v.replace(",", ".")) : null))
    .refine((v) => v == null || (Number.isFinite(v) && v >= 20 && v <= 400)),
});
const readMs = (form: FormData) => msSchema.safeParse({ title: form.get("title") ?? "", due_on: form.get("due_on") ?? "", target_kg: form.get("target_kg") ?? "" });

export async function addMilestone(form: FormData) {
  const { supabase } = await requireCoach();
  const id = uuid.parse(form.get("client_id"));
  const d = readMs(form);
  if (!d.success) done(id, "check");
  const start_kg = d.data.target_kg != null ? await latestWeight(supabase, id) : null;
  const { error } = await supabase.from("roadmap_milestones").insert({ client_id: id, ...d.data, start_kg });
  done(id, error ? "sql" : undefined);
}

export async function saveMilestone(form: FormData) {
  const { supabase } = await requireCoach();
  const clientId = uuid.parse(form.get("client_id"));
  const msId = uuid.parse(form.get("id"));
  const d = readMs(form);
  if (!d.success) done(clientId, "check");
  const { data: before } = await supabase.from("roadmap_milestones").select("target_kg, start_kg").eq("id", msId).maybeSingle();
  const newTarget = before && d.data.target_kg != null && Number(before.target_kg) !== d.data.target_kg;
  const start_kg = newTarget || (d.data.target_kg != null && before?.start_kg == null) ? await latestWeight(supabase, clientId) : undefined;
  await supabase
    .from("roadmap_milestones")
    .update({ ...d.data, ...(start_kg !== undefined ? { start_kg } : {}) })
    .eq("id", msId)
    .eq("client_id", clientId);
  done(clientId);
}

export async function toggleMilestone(form: FormData) {
  const { supabase } = await requireCoach();
  const clientId = uuid.parse(form.get("client_id"));
  const msId = uuid.parse(form.get("id"));
  const isDone = form.get("done") === "true";
  await supabase.from("roadmap_milestones").update({ done_at: isDone ? null : new Date().toISOString() }).eq("id", msId).eq("client_id", clientId);
  done(clientId);
}

export async function deleteMilestone(form: FormData) {
  const { supabase } = await requireCoach();
  const clientId = uuid.parse(form.get("client_id"));
  await supabase.from("roadmap_milestones").delete().eq("id", uuid.parse(form.get("id"))).eq("client_id", clientId);
  done(clientId);
}
