// Branded PDFs of a client's plan: the programme, one workout, or everything.
// A4 only: the footer is placed from the top because react-pdf drops absolute text set from the bottom.
// Pure layout: give it prepared data (see PdfData) and it returns a react-pdf Document.
import React from "react";
import { Document, Page, View, Text, Font, StyleSheet } from "@react-pdf/renderer";
import { mix, type Brand } from "@/lib/brand";

export type PdfTheme = "light" | "dark";

export type PdfExercise = {
  label: string; // A, B1, B2
  group: string | null; // "Superset" on the first of a group
  /** Athletes: "Speed" on the first exercise of each part of the session. */
  block?: string | null;
  name: string;
  warmups: number;
  sets: number;
  reps: string;
  tempo: string | null;
  effort: string | null;
  rest: string;
  intensifier: string | null;
  notes: string | null;
};
export type PdfWorkout = { name: string; days: string; notes: string | null; exercises: PdfExercise[] };
export type PdfProgramme = { name: string; notes: string | null; workouts: PdfWorkout[] };

export type PdfMealItem = { food: string; amount: string; kcal: number; cooked?: string };
export type PdfMeal = { name: string; notes: string | null; items: PdfMealItem[]; kcal: number };
export type PdfDayType = {
  name: string;
  days: string;
  targets: { label: string; value: string }[];
  portions: { label: string; value: string }[];
  notes: string | null;
  meals: PdfMeal[];
};
export type PdfNutrition = { style: string; notes: string | null; dayTypes: PdfDayType[] };

export type PdfCardioSession = { day: string; kind: string; detail: string; timing: string | null; notes: string | null };
export type PdfCardio = { weeklyMinutes: number | null; dailySteps: number | null; sessions: PdfCardioSession[] };

export type PdfWeekDay = { day: string; training: string | null; cardio: string | null; food: string | null };

export type PdfData = {
  kind: "programme" | "workout" | "full";
  theme: PdfTheme;
  clientName: string;
  madeOn: string; // "29 November 2026"
  programme?: PdfProgramme | null;
  workout?: PdfWorkout | null;
  nutrition?: PdfNutrition | null;
  cardio?: PdfCardio | null;
  week?: PdfWeekDay[];
  weekNote?: string | null;
  habits?: string[];
  supplements?: { name: string; detail: string; notes?: string }[];
  checkinDay?: string | null;
  brand: Brand; // the coach this plan is from
};

let fontsReady = false;
/** fontDir: folder holding the Barlow Condensed and Inter .woff files. */
export function registerPdfFonts(fontDir: string) {
  if (fontsReady) return;
  Font.register({
    family: "Barlow",
    fonts: [
      { src: `${fontDir}/barlow-condensed-latin-800-italic.woff`, fontWeight: 800, fontStyle: "italic" },
      { src: `${fontDir}/barlow-condensed-latin-900-italic.woff`, fontWeight: 900, fontStyle: "italic" },
      { src: `${fontDir}/barlow-condensed-latin-600-normal.woff`, fontWeight: 600 },
      { src: `${fontDir}/barlow-condensed-latin-800-normal.woff`, fontWeight: 800 },
    ],
  });
  Font.register({
    family: "Inter",
    fonts: [
      { src: `${fontDir}/inter-latin-400-normal.woff`, fontWeight: 400 },
      { src: `${fontDir}/inter-latin-600-normal.woff`, fontWeight: 600 },
      { src: `${fontDir}/inter-latin-700-normal.woff`, fontWeight: 700 },
    ],
  });
  Font.registerHyphenationCallback((w) => [w]); // never split words across lines
  fontsReady = true;
}

const paletteFor = ({ ACCENT, ACCENT_HI, IS_IMPACT }: Brand) => ({
  light: { bg: "#ffffff", fg: "#111113", muted: "#6b6469", line: "#e7e2e5", soft: IS_IMPACT ? "#fff0f6" : mix(ACCENT, "#ffffff", 0.93), panel: "#f7f5f6", pinkText: IS_IMPACT ? "#d81b6f" : mix(ACCENT, "#000000", 0.15) },
  dark: { bg: "#060607", fg: "#ffffff", muted: "#a8a0a6", line: "#2a2629", soft: IS_IMPACT ? "#2a0f1c" : mix(ACCENT, "#000000", 0.84), panel: "#141214", pinkText: ACCENT_HI },
});

export function makeStyles(theme: PdfTheme, b: Brand) {
  const c = paletteFor(b)[theme];
  const PINK = b.ACCENT;
  return {
    c,
    b,
    s: StyleSheet.create({
      page: { backgroundColor: c.bg, color: c.fg, fontFamily: "Inter", fontSize: 9, lineHeight: 1.4, paddingTop: 34, paddingBottom: 46, paddingHorizontal: 36 },
      header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 18 },
      brand: { fontFamily: "Barlow", fontWeight: 900, fontStyle: "italic", fontSize: 18, letterSpacing: 0.4 },
      brandDot: { color: PINK },
      headerRight: { fontSize: 8, color: c.muted, textAlign: "right" },
      eyebrow: { fontSize: 7.5, letterSpacing: 1.4, textTransform: "uppercase", color: c.pinkText, fontWeight: 700, marginBottom: 3 },
      h1: { fontFamily: "Barlow", fontWeight: 900, fontStyle: "italic", fontSize: 34, lineHeight: 0.95, textTransform: "uppercase" },
      h1Outline: { color: PINK },
      h2: { fontFamily: "Barlow", fontWeight: 800, fontStyle: "italic", fontSize: 18, lineHeight: 1, textTransform: "uppercase" },
      h3: { fontFamily: "Barlow", fontWeight: 800, fontSize: 12, textTransform: "uppercase", letterSpacing: 0.3 },
      rule: { height: 3, width: 46, backgroundColor: PINK, marginTop: 8, marginBottom: 14 },
      lede: { fontSize: 10, color: c.muted, maxWidth: 420, marginBottom: 12 },
      section: { marginTop: 18 },
      sectionHead: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", borderBottomWidth: 1.5, borderBottomColor: PINK, paddingBottom: 5, marginBottom: 8 },
      chip: { fontSize: 7.5, fontWeight: 700, color: c.pinkText, backgroundColor: c.soft, paddingVertical: 2, paddingHorizontal: 6, borderRadius: 8, textTransform: "uppercase", letterSpacing: 0.6 },
      note: { fontSize: 8.5, color: c.muted, marginBottom: 6 },
      // exercise table
      tHead: { flexDirection: "row", paddingVertical: 4, borderBottomWidth: 0.75, borderBottomColor: c.line },
      th: { fontSize: 6.8, color: c.muted, textTransform: "uppercase", letterSpacing: 0.8, fontWeight: 700 },
      tRow: { flexDirection: "row", flexWrap: "wrap", paddingVertical: 6, borderBottomWidth: 0.75, borderBottomColor: c.line, alignItems: "flex-start" },
      cLabel: { width: 22 },
      cName: { flexGrow: 1, flexBasis: 0, paddingRight: 6 },
      cSets: { width: 34 },
      cReps: { width: 40 },
      cTempo: { width: 42 },
      cEffort: { width: 40 },
      cRest: { width: 34 },
      cInt: { width: 120, paddingLeft: 6 },
      label: { fontFamily: "Barlow", fontWeight: 800, fontStyle: "italic", fontSize: 12, color: PINK, lineHeight: 1 },
      exName: { fontWeight: 700, fontSize: 9.2 },
      exNote: { fontSize: 7.6, color: c.muted, marginTop: 1.5 },
      groupTag: { fontSize: 6.8, color: c.pinkText, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 1 },
      cell: { fontSize: 8.6 },
      cellSub: { fontSize: 7, color: c.muted },
      intBox: { backgroundColor: c.soft, borderLeftWidth: 2, borderLeftColor: PINK, paddingVertical: 3, paddingHorizontal: 5, borderRadius: 2 },
      intText: { fontSize: 7.4, color: c.fg },
      // log boxes for a single workout
      logRow: { width: "100%", flexDirection: "row", flexWrap: "wrap", marginTop: 6, paddingLeft: 22, gap: 5 },
      logBox: { width: 74, height: 30, borderWidth: 0.9, borderColor: theme === "dark" ? "#4a4448" : "#cfc8cc", borderRadius: 4, paddingHorizontal: 4, paddingTop: 3, justifyContent: "space-between", paddingBottom: 2 },
      logBoxWarm: { borderStyle: "dashed" },
      logBoxLabel: { fontSize: 6, color: c.pinkText, textTransform: "uppercase", letterSpacing: 0.5, fontWeight: 700 },
      logBoxHint: { fontSize: 5.6, color: c.muted },
      // stat tiles
      tiles: { flexDirection: "row", gap: 6, marginBottom: 8 },
      tile: { flexGrow: 1, flexBasis: 0, backgroundColor: c.panel, borderRadius: 6, paddingVertical: 7, paddingHorizontal: 8 },
      tileValue: { fontFamily: "Barlow", fontWeight: 800, fontSize: 16, lineHeight: 1 },
      tileLabel: { fontSize: 6.8, color: c.muted, textTransform: "uppercase", letterSpacing: 0.8, marginTop: 3 },
      // meals
      mealGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
      meal: { width: "49%", marginBottom: 8, borderWidth: 0.75, borderColor: c.line, borderRadius: 6, padding: 8 },
      mealHead: { flexDirection: "row", justifyContent: "space-between", marginBottom: 4 },
      item: { flexDirection: "row", paddingVertical: 2, borderTopWidth: 0.5, borderTopColor: c.line },
      habit: { flexDirection: "row", alignItems: "center", paddingVertical: 4, borderBottomWidth: 0.75, borderBottomColor: c.line },
      habitBox: { width: 9, height: 9, borderRadius: 5, backgroundColor: PINK, marginRight: 9 },
      habitText: { fontSize: 9.5, flexGrow: 1, flexBasis: 0 },
      // week grid
      weekRow: { flexDirection: "row", borderBottomWidth: 0.75, borderBottomColor: c.line, paddingVertical: 6 },
      weekDay: { width: 44, fontFamily: "Barlow", fontWeight: 800, fontStyle: "italic", fontSize: 12, textTransform: "uppercase", color: PINK },
      weekCell: { flexGrow: 1, flexBasis: 0, paddingRight: 6, fontSize: 8.6 },
      footerRule: { position: "absolute", top: 806, left: 36, right: 36, height: 0.75, backgroundColor: c.line },
      footerLeft: { position: "absolute", top: 812, left: 36, fontSize: 7, color: c.muted },
      footerRight: { position: "absolute", top: 812, right: 36, width: 60, textAlign: "right", fontSize: 7, color: c.muted },
    }),
  };
}

type S = ReturnType<typeof makeStyles>;

function Header({ st, d }: { st: S; d: PdfData }) {
  return (
    <View style={st.s.header} fixed>
      <Text style={st.s.brand}>
        {st.b.WORDMARK}<Text style={st.s.brandDot}>.</Text>
      </Text>
      <Text style={st.s.headerRight}>{d.clientName}</Text>
    </View>
  );
}

function Footer({ st, d }: { st: S; d: PdfData }) {
  return (
    <>
      <View style={st.s.footerRule} fixed />
      <Text style={st.s.footerLeft} fixed>
        {st.b.BRAND_NAME} · Made for {d.clientName} on {d.madeOn}. Just for you, please don&apos;t share.
      </Text>
      <Text style={st.s.footerRight} fixed render={({ pageNumber, totalPages }) => `${pageNumber} of ${totalPages}`} />
    </>
  );
}

function Title({ st, eyebrow, line1, line2, lede }: { st: S; eyebrow: string; line1: string; line2?: string; lede?: string | null }) {
  return (
    <View>
      <Text style={st.s.eyebrow}>{eyebrow}</Text>
      <Text style={st.s.h1}>{line1}</Text>
      {line2 ? <Text style={[st.s.h1, st.s.h1Outline]}>{line2}</Text> : null}
      <View style={st.s.rule} />
      {lede ? <Text style={st.s.lede}>{lede}</Text> : null}
    </View>
  );
}

function ExerciseTable({ st, w, logBoxes }: { st: S; w: PdfWorkout; logBoxes?: boolean }) {
  const s = st.s;
  // Tempo and effort are optional: only print a column if this session uses it.
  const showTempo = w.exercises.some((e) => e.tempo);
  const showEffort = w.exercises.some((e) => e.effort);
  return (
    <View>
      <View style={s.tHead} fixed={false}>
        <Text style={[s.th, s.cLabel]}> </Text>
        <Text style={[s.th, s.cName]}>Exercise</Text>
        <Text style={[s.th, s.cSets]}>Sets</Text>
        <Text style={[s.th, s.cReps]}>Reps</Text>
        {showTempo ? <Text style={[s.th, s.cTempo]}>Tempo</Text> : null}
        {showEffort ? <Text style={[s.th, s.cEffort]}>Effort</Text> : null}
        <Text style={[s.th, s.cRest]}>Rest</Text>
        <Text style={[s.th, s.cInt]}>Intensifier</Text>
      </View>
      {w.exercises.map((e, i) => (
        <View key={i} style={s.tRow} wrap={false}>
          <Text style={[s.label, s.cLabel]}>{e.label}</Text>
          <View style={s.cName}>
            {e.block ? <Text style={s.groupTag}>{e.block}</Text> : null}
            {e.group ? <Text style={s.groupTag}>{e.group}</Text> : null}
            <Text style={s.exName}>{e.name}</Text>
            {e.notes ? <Text style={s.exNote}>{e.notes}</Text> : null}
          </View>
          <View style={s.cSets}>
            <Text style={s.cell}>{e.sets}</Text>
            {e.warmups ? <Text style={s.cellSub}>+{e.warmups} warm-up</Text> : null}
          </View>
          <Text style={[s.cell, s.cReps]}>{e.reps}</Text>
          {showTempo ? <Text style={[s.cell, s.cTempo]}>{e.tempo ?? "–"}</Text> : null}
          {showEffort ? <Text style={[s.cell, s.cEffort]}>{e.effort ?? "–"}</Text> : null}
          <Text style={[s.cell, s.cRest]}>{e.rest}</Text>
          <View style={s.cInt}>
            {e.intensifier ? (
              <View style={s.intBox}>
                <Text style={s.intText}>{e.intensifier}</Text>
              </View>
            ) : (
              <Text style={s.cellSub}> </Text>
            )}
          </View>
          {logBoxes ? (
            <View style={s.logRow}>
              {Array.from({ length: e.warmups }, (_, n) => (
                <View key={`w${n}`} style={[s.logBox, s.logBoxWarm]}>
                  <Text style={s.logBoxLabel}>Warm-up {n + 1}</Text>
                  <Text style={s.logBoxHint}>kg       reps</Text>
                </View>
              ))}
              {Array.from({ length: e.sets }, (_, n) => (
                <View key={n} style={s.logBox}>
                  <Text style={s.logBoxLabel}>Set {n + 1}</Text>
                  <Text style={s.logBoxHint}>kg       reps</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}

function WorkoutSection({ st, w, logBoxes }: { st: S; w: PdfWorkout; logBoxes?: boolean }) {
  return (
    <View style={st.s.section}>
      <View style={st.s.sectionHead} wrap={false}>
        <Text style={st.s.h2}>{logBoxes ? "The session" : w.name}</Text>
        <Text style={st.s.chip}>{w.days}</Text>
      </View>
      {w.notes ? <Text style={st.s.note}>{w.notes}</Text> : null}
      <ExerciseTable st={st} w={w} logBoxes={logBoxes} />
    </View>
  );
}

function ProgrammePages({ st, d, p, standalone }: { st: S; d: PdfData; p: PdfProgramme; standalone: boolean }) {
  return (
    <Page size="A4" style={st.s.page} wrap>
      <Header st={st} d={d} />
      <Footer st={st} d={d} />
      <Title
        st={st}
        eyebrow={standalone ? "Training programme" : "Part 1 · Training"}
        line1={p.name}
        lede={p.notes ?? `${p.workouts.length} ${p.workouts.length === 1 ? "workout" : "workouts"}. Warm up well, keep good form, and log every set in the app so ${st.b.COACH_NAME} can see how you're getting on.`}
      />
      {p.workouts.map((w, i) => (
        <WorkoutSection key={i} st={st} w={w} />
      ))}
      <HowTo st={st} workouts={p.workouts} />
    </Page>
  );
}

function HowTo({ st, workouts }: { st: S; workouts: PdfWorkout[] }) {
  const all = workouts.flatMap((w) => w.exercises);
  const tempo = all.some((e) => e.tempo);
  const rir = all.some((e) => e.effort?.includes("RIR"));
  const parts = [
    tempo ? "Tempo is lowering, pause, lifting, pause, in seconds, so 3-1-1-0 means three seconds down." : "",
    rir ? "RIR is reps in reserve: how many more good reps you could have done." : "",
    "Linked letters (B1, B2) are done back to back as a superset. Intensifiers go on the set shown, once your normal reps are done.",
  ].filter(Boolean);
  return (
    <View style={[st.s.section, { backgroundColor: st.c.panel, borderRadius: 6, padding: 10 }]} wrap={false}>
      <Text style={[st.s.h3, { marginBottom: 4 }]}>How to read this</Text>
      <Text style={st.s.note}>
        {parts.join(" ")}
      </Text>
    </View>
  );
}

function NutritionPages({ st, d, n }: { st: S; d: PdfData; n: PdfNutrition }) {
  const s = st.s;
  return (
    <Page size="A4" style={s.page} wrap>
      <Header st={st} d={d} />
      <Footer st={st} d={d} />
      <Title st={st} eyebrow="Part 2 · Nutrition" line1="Your food" line2={n.style} lede={n.notes} />
      {n.dayTypes.map((t, i) => (
        <View key={i} style={s.section}>
          <View style={s.sectionHead} wrap={false}>
            <Text style={s.h2}>{t.name}</Text>
            <Text style={s.chip}>{t.days}</Text>
          </View>
          {t.targets.length ? (
            <View style={s.tiles} wrap={false}>
              {t.targets.map((x, k) => (
                <View key={k} style={s.tile}>
                  <Text style={s.tileValue}>{x.value}</Text>
                  <Text style={s.tileLabel}>{x.label}</Text>
                </View>
              ))}
            </View>
          ) : null}
          {t.portions.length ? (
            <View style={s.tiles} wrap={false}>
              {t.portions.map((x, k) => (
                <View key={k} style={s.tile}>
                  <Text style={s.tileValue}>{x.value}</Text>
                  <Text style={s.tileLabel}>{x.label}</Text>
                </View>
              ))}
            </View>
          ) : null}
          {t.notes ? <Text style={s.note}>{t.notes}</Text> : null}
          {!t.meals.length ? (
            <Text style={s.note}>{t.portions.length ? "Build each meal from your hand portions, spread across the day." : "Log your food in the app and aim for these numbers. Protein first, then fill in the rest."}</Text>
          ) : null}
          {t.meals.some((m) => m.items.some((it) => it.cooked)) ? <Text style={s.note}>Weights are raw, before cooking. The cooked amount is a rough guide.</Text> : null}
          <View style={s.mealGrid}>
          {t.meals.map((m, k) => (
            <View key={k} style={s.meal} wrap={false}>
              <View style={s.mealHead}>
                <Text style={s.h3}>{m.name}</Text>
                <Text style={s.cellSub}>{Math.round(m.kcal)} kcal</Text>
              </View>
              {m.notes ? <Text style={s.exNote}>{m.notes}</Text> : null}
              {m.items.map((it, j) => (
                <View key={j} style={s.item}>
                  <View style={{ flexGrow: 1, flexBasis: 0 }}>
                    <Text style={s.cell}>{it.food}</Text>
                    {it.cooked ? <Text style={s.cellSub}>{it.cooked}</Text> : null}
                  </View>
                  <Text style={[s.cell, { width: 86, textAlign: "right" }]}>{it.amount}</Text>
                  <Text style={[s.cellSub, { width: 42, textAlign: "right", paddingTop: 1 }]}>{Math.round(it.kcal)}</Text>
                </View>
              ))}
            </View>
          ))}
          </View>
        </View>
      ))}
    </Page>
  );
}

function CardioPage({ st, d, c }: { st: S; d: PdfData; c: PdfCardio }) {
  const s = st.s;
  return (
    <Page size="A4" style={s.page} wrap>
      <Header st={st} d={d} />
      <Footer st={st} d={d} />
      <Title st={st} eyebrow="Part 3 · Cardio and steps" line1="Keep" line2="moving" lede="Steps and cardio do a lot of quiet work. Little and often wins." />
      <View style={s.tiles}>
        <View style={s.tile}>
          <Text style={s.tileValue}>{c.dailySteps ? c.dailySteps.toLocaleString("en-GB") : "–"}</Text>
          <Text style={s.tileLabel}>Steps a day</Text>
        </View>
        <View style={s.tile}>
          <Text style={s.tileValue}>{c.weeklyMinutes ? `${c.weeklyMinutes} min` : "–"}</Text>
          <Text style={s.tileLabel}>Cardio a week</Text>
        </View>
        <View style={s.tile}>
          <Text style={s.tileValue}>{c.sessions.length}</Text>
          <Text style={s.tileLabel}>Sessions set</Text>
        </View>
      </View>
      {c.sessions.length ? (
        <View style={s.section}>
          <View style={s.sectionHead}>
            <Text style={s.h2}>Sessions</Text>
          </View>
          {c.sessions.map((x, i) => (
            <View key={i} style={s.tRow} wrap={false}>
              <Text style={[s.label, { width: 44, textTransform: "uppercase" }]}>{x.day}</Text>
              <View style={{ flexGrow: 1, flexBasis: 0 }}>
                <Text style={s.exName}>{x.kind}</Text>
                {x.notes ? <Text style={s.exNote}>{x.notes}</Text> : null}
              </View>
              <Text style={[s.cell, { width: 170 }]}>{x.detail}</Text>
              <Text style={[s.cellSub, { width: 80, textAlign: "right", paddingTop: 1 }]}>{x.timing ?? ""}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </Page>
  );
}

function WeekPage({ st, d }: { st: S; d: PdfData }) {
  const s = st.s;
  const p = d.programme,
    n = d.nutrition,
    c = d.cardio;
  return (
    <Page size="A4" style={s.page}>
      <Header st={st} d={d} />
      <Footer st={st} d={d} />
      <Title st={st} eyebrow="Your plan" line1={d.clientName.split(" ")[0]} line2="at a glance" lede={`Everything ${st.b.COACH_NAME} has set for you, in one place. The app always has the latest version, so if anything changes, it's there first.`} />
      <View style={s.tiles}>
        <View style={s.tile}>
          <Text style={s.tileValue}>{p ? p.workouts.length : "–"}</Text>
          <Text style={s.tileLabel}>Workouts</Text>
        </View>
        <View style={s.tile}>
          <Text style={s.tileValue}>{n?.dayTypes[0]?.targets[0]?.value ?? "–"}</Text>
          <Text style={s.tileLabel}>{n?.dayTypes[0] ? `${n.dayTypes[0].name}` : "Food"}</Text>
        </View>
        <View style={s.tile}>
          <Text style={s.tileValue}>{c?.dailySteps ? c.dailySteps.toLocaleString("en-GB") : "–"}</Text>
          <Text style={s.tileLabel}>Steps a day</Text>
        </View>
        <View style={s.tile}>
          <Text style={s.tileValue}>{d.checkinDay ?? "Any day"}</Text>
          <Text style={s.tileLabel}>Check-in</Text>
        </View>
      </View>
      <View style={s.section}>
        <View style={s.sectionHead}>
          <Text style={s.h2}>Your week</Text>
        </View>
        <View style={[s.weekRow, { paddingVertical: 3 }]}>
          <Text style={[s.th, { width: 44 }]}> </Text>
          <Text style={[s.th, s.weekCell]}>Training</Text>
          <Text style={[s.th, s.weekCell]}>Cardio</Text>
          <Text style={[s.th, s.weekCell]}>Food</Text>
        </View>
        {(d.week ?? []).map((w, i) => (
          <View key={i} style={s.weekRow}>
            <Text style={s.weekDay}>{w.day}</Text>
            <Text style={[s.weekCell, w.training ? { fontWeight: 700 } : { color: st.c.muted }]}>{w.training ?? "Rest"}</Text>
            <Text style={[s.weekCell, w.cardio ? {} : { color: st.c.muted }]}>{w.cardio ?? "–"}</Text>
            <Text style={s.weekCell}>{w.food ?? "–"}</Text>
          </View>
        ))}
      </View>
      {d.weekNote ? <Text style={[s.note, { marginTop: 6 }]}>{d.weekNote}</Text> : null}
      {d.habits?.length ? (
        <View style={s.section} wrap={false}>
          <View style={s.sectionHead}>
            <Text style={s.h2}>Daily habits</Text>
          </View>
          {d.habits.map((h, i) => (
            <View key={i} style={s.habit}>
              <View style={s.habitBox} />
              <Text style={s.habitText}>{h}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {d.supplements?.length ? (
        <View style={s.section} wrap={false}>
          <View style={s.sectionHead}>
            <Text style={s.h2}>Supplements</Text>
          </View>
          {d.supplements.map((x, i) => (
            <View key={i} style={s.habit}>
              <View style={s.habitBox} />
              <Text style={s.habitText}>
                <Text style={{ fontWeight: 700 }}>{x.name}</Text>
                {x.detail ? `  ${x.detail}` : ""}
                {x.notes ? `. ${x.notes}` : ""}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      <View style={[s.section, { backgroundColor: st.c.soft, borderRadius: 6, padding: 10 }]} wrap={false}>
        <Text style={[s.h3, { marginBottom: 3 }]}>A quick word from {st.b.COACH_NAME}</Text>
        <Text style={s.note}>
          Consistency beats perfect. Hit your steps, get your sessions in, and check in honestly, good weeks and bad. If something isn&apos;t working, tell me and we&apos;ll sort it.
        </Text>
      </View>
    </Page>
  );
}

export function PlanPdf({ data: d }: { data: PdfData }) {
  const st = makeStyles(d.theme, d.brand);
  const title = d.kind === "workout" ? `${d.workout?.name} · ${d.clientName}` : d.kind === "programme" ? `Programme · ${d.clientName}` : `Full plan · ${d.clientName}`;
  return (
    <Document title={title} author={d.brand.BRAND_NAME} creator={d.brand.BRAND_NAME} producer={d.brand.BRAND_NAME} language="en-GB">
      {d.kind === "workout" && d.workout ? (
        <Page size="A4" style={st.s.page} wrap>
          <Header st={st} d={d} />
          <Footer st={st} d={d} />
          <Title st={st} eyebrow={d.programme?.name ?? "Workout"} line1={d.workout.name} lede={`${d.workout.days === "Any day" ? "Any day you like" : d.workout.days}. Write your weights and reps in the boxes as you go, then pop them in the app afterwards.`} />
          <WorkoutSection st={st} w={d.workout} logBoxes />
          <HowTo st={st} workouts={[d.workout]} />
        </Page>
      ) : null}
      {d.kind === "programme" && d.programme ? <ProgrammePages st={st} d={d} p={d.programme} standalone /> : null}
      {d.kind === "full" ? (
        <>
          <WeekPage st={st} d={d} />
          {d.programme ? <ProgrammePages st={st} d={d} p={d.programme} standalone={false} /> : null}
          {d.nutrition ? <NutritionPages st={st} d={d} n={d.nutrition} /> : null}
          {d.cardio ? <CardioPage st={st} d={d} c={d.cardio} /> : null}
        </>
      ) : null}
    </Document>
  );
}
