// The printed 4-week gym plan: a front page, then a sheet per session with its warm-up, main session
// (boxes to write four weeks of weights and reps in) and cool-down. A4, white pages, made to write on.
// Pure layout, like PlanPdf.tsx. Boxes are drawn, because the fonts have no tick-box character.
import React from "react";
import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { Brand } from "@/lib/brand";
import type { Move } from "@/lib/warmups";
import { makeStyles } from "./PlanPdf";

export type GymPlanExercise = {
  label: string;
  group: string | null;
  name: string;
  sets: number;
  reps: string;
  timed: boolean;
  buildUp: number;
  tempo: string | null;
  effort: string | null;
  rest: string | null;
  intensifier: string | null;
  notes: string | null;
};
type MoveBlock = { minutes: number; moves: Move[] } | null;
export type GymPlanSession = { name: string; days: string | null; warmup: MoveBlock; cooldown: MoveBlock; exercises: GymPlanExercise[] };
export type GymPlanData = {
  planName: string;
  personName: string | null;
  startDate: string | null;
  /** Typed when printing. Empty = lines to write on. */
  goal: string | null;
  measure: string | null;
  notes: string | null;
  daysPerWeek: number;
  weeks: { date: string | null; note: string }[];
  sessions: GymPlanSession[];
  cardio: { weeklyMinutes: number | null; dailySteps: number | null; sessions: { day: string; text: string }[] } | null;
  brand: Brand;
};

const INK = "#8d868b"; // lines to write on: dark enough for a cheap printer

const g = StyleSheet.create({
  tight: { marginTop: 13 }, // keeps the front page to one side
  fill: { flexDirection: "row", gap: 16, marginBottom: 14 },
  fillItem: { flexGrow: 1, flexBasis: 0, flexDirection: "row", alignItems: "flex-end" },
  fillLabel: { fontSize: 8.5, fontWeight: 700, marginRight: 6 },
  fillLine: { flexGrow: 1, borderBottomWidth: 0.9, borderBottomColor: INK, minHeight: 15, fontSize: 10, paddingLeft: 2 },
  sheetHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 8 },
  block: { borderRadius: 5, padding: 8 },
  blockHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  ticks: { flexDirection: "row", alignItems: "center", gap: 8 },
  tick: { flexDirection: "row", alignItems: "center", gap: 3 },
  box: { width: 10, height: 10, borderWidth: 0.9, borderColor: INK, borderRadius: 2, backgroundColor: "#ffffff" },
  moves: { flexDirection: "row", flexWrap: "wrap" },
  move: { width: "50%", paddingRight: 8, paddingVertical: 1.5, fontSize: 8.5 },
  row: { flexDirection: "row", paddingVertical: 5, borderBottomWidth: 0.75 },
  cName: { flexGrow: 1, flexBasis: 0, paddingRight: 6 },
  cInt: { width: 74, paddingRight: 6 },
  cWeek: { width: 79, paddingLeft: 5, paddingRight: 3, borderLeftWidth: 0.75 },
  setLine: { flexDirection: "row", alignItems: "flex-end", height: 17, gap: 5 },
  setNo: { width: 5, fontSize: 7, lineHeight: 1 },
  write: { flexGrow: 1, flexBasis: 0, borderBottomWidth: 0.75, borderBottomColor: INK, height: 14 },
  unit: { flexGrow: 1, flexBasis: 0, fontSize: 6.8, lineHeight: 1, textAlign: "center" },
});

type S = ReturnType<typeof makeStyles>;

function Frame({ st, d, children }: { st: S; d: GymPlanData; children: React.ReactNode }) {
  const s = st.s;
  return (
    <Page size="A4" style={s.page} wrap>
      <View style={[s.header, { marginBottom: 20 }]} fixed>
        <Text style={s.brand}>
          {st.b.WORDMARK}
          <Text style={s.brandDot}>.</Text>
        </Text>
        <Text style={s.headerRight}>{[d.personName, d.planName].filter(Boolean).join(" · ")}</Text>
      </View>
      <View style={s.footerRule} fixed />
      <Text style={s.footerLeft} fixed>
        {st.b.BRAND_NAME} · 4-week plan · If something hurts, stop and tell {st.b.COACH_NAME}.
      </Text>
      <Text style={s.footerRight} fixed render={({ pageNumber, totalPages }) => `${pageNumber} of ${totalPages}`} />
      {children}
    </Page>
  );
}

function Fill({ label, value }: { label: string; value?: string | null }) {
  return (
    <View style={g.fillItem}>
      <Text style={g.fillLabel}>{label}</Text>
      <Text style={g.fillLine}>{value || " "}</Text>
    </View>
  );
}

/** What was typed, or lines to write it on by hand. */
function GoalBox({ label, value }: { label: string; value: string | null }) {
  return (
    <View style={{ flexGrow: 1, flexBasis: 0 }}>
      <Text style={{ fontSize: 8.5, fontWeight: 700 }}>{label}</Text>
      {value ? (
        <Text style={{ fontSize: 10, marginTop: 4 }}>{value}</Text>
      ) : (
        [0, 1].map((i) => <View key={i} style={{ height: 19, borderBottomWidth: 0.9, borderBottomColor: INK }} />)
      )}
    </View>
  );
}

function FrontPage({ st, d }: { st: S; d: GymPlanData }) {
  const s = st.s;
  const all = d.sessions.flatMap((x) => x.exercises);
  const has = (f: (e: GymPlanExercise) => unknown) => all.some(f);
  const how = [
    "Each session has its own sheet: warm up, do the main session, then cool down.",
    "Write the weight and reps for every set in that week's column, so you know what to beat next time.",
    has((e) => e.buildUp) ? "Build-up sets are lighter sets before your working sets. They don't need writing down." : "",
    has((e) => e.effort?.includes("RIR")) ? "RIR is reps in reserve: how many more good reps you could have done." : "",
    has((e) => e.effort?.includes("RPE")) ? "RPE is how hard a set feels out of 10, where 10 is nothing left." : "",
    has((e) => e.tempo) ? "Tempo is lowering, pause, lifting, pause, in seconds. 3-0-1-0 means three seconds down, one second up." : "",
    has((e) => e.group) ? "Matching letters (B1, B2) are done back to back, then rest." : "",
  ].filter(Boolean);
  return (
    <Frame st={st} d={d}>
      <Text style={s.eyebrow}>4-week training plan</Text>
      <Text style={s.h1}>{d.planName}</Text>
      <View style={s.rule} />
      <View style={g.fill}>
        <Fill label="Name" value={d.personName} />
        <Fill label="Start date" value={d.startDate} />
      </View>
      {d.notes ? <Text style={s.lede}>{d.notes}</Text> : null}

      <View style={{ marginTop: 6 }} wrap={false}>
        <View style={s.sectionHead}>
          <Text style={s.h2}>Your goal</Text>
        </View>
        <View style={{ flexDirection: "row", gap: 16 }}>
          <GoalBox label="What I want from these four weeks" value={d.goal} />
          <GoalBox label="How I'll know I've got there" value={d.measure} />
        </View>
      </View>

      <View style={[s.section, g.tight]} wrap={false}>
        <View style={s.sectionHead}>
          <Text style={s.h2}>Your four weeks</Text>
          <Text style={s.chip}>
            {d.daysPerWeek} {d.daysPerWeek === 1 ? "session" : "sessions"} a week
          </Text>
        </View>
        {d.weeks.map((w, i) => (
          <View key={i} style={s.weekRow}>
            <Text style={[s.weekDay, { width: 62 }]}>Week {i + 1}</Text>
            {w.date ? <Text style={{ width: 52, fontSize: 9, color: st.c.muted }}>{w.date}</Text> : null}
            <Text style={[s.weekCell, { fontSize: 9.5 }]}>{w.note || " "}</Text>
          </View>
        ))}
      </View>

      <View style={[s.section, g.tight]} wrap={false}>
        <View style={s.sectionHead}>
          <Text style={s.h2}>Your sessions</Text>
          <Text style={s.chip}>Tick them off</Text>
        </View>
        {d.sessions.map((x, i) => (
          <View key={i} style={[s.weekRow, { alignItems: "center" }]}>
            <View style={{ flexGrow: 1, flexBasis: 0, paddingRight: 8 }}>
              <Text style={s.exName}>
                {x.name}
                <Text style={{ fontSize: 7.6, fontWeight: 400, color: st.c.muted }}>{"  "}{[x.days, `${x.exercises.length} ${x.exercises.length === 1 ? "exercise" : "exercises"}`].filter(Boolean).join(" · ")}</Text>
              </Text>
            </View>
            <WeekTicks />
          </View>
        ))}
      </View>

      {d.cardio ? (
        <View style={[s.section, g.tight]} wrap={false}>
          <View style={s.sectionHead}>
            <Text style={s.h2}>Cardio</Text>
            <Text style={s.chip}>
              {[d.cardio.weeklyMinutes ? `${d.cardio.weeklyMinutes} min a week` : null, d.cardio.dailySteps ? `${d.cardio.dailySteps.toLocaleString("en-GB")} steps a day` : null].filter(Boolean).join(" · ") || "Each week"}
            </Text>
          </View>
          {d.cardio.sessions.map((c, i) => (
            <View key={i} style={s.weekRow}>
              <Text style={[s.weekCell, { flexGrow: 0, flexBasis: 62, fontWeight: 700 }]}>{c.day}</Text>
              <Text style={s.weekCell}>{c.text}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={[s.section, g.tight, { backgroundColor: st.c.panel, borderRadius: 6, padding: 10 }]} wrap={false}>
        <Text style={[s.h3, { marginBottom: 4 }]}>How to use your plan</Text>
        {how.map((h, i) => (
          <Text key={i} style={[s.note, { marginBottom: 2 }]}>
            {h}
          </Text>
        ))}
      </View>
    </Frame>
  );
}

/** Four boxes to tick, one a week. */
function WeekTicks() {
  return (
    <View style={g.ticks}>
      {[1, 2, 3, 4].map((w) => (
        <View key={w} style={g.tick}>
          <Text style={{ fontSize: 7.5 }}>Wk {w}</Text>
          <View style={g.box} />
        </View>
      ))}
    </View>
  );
}

/** Headings over the two boxes for each set. */
function Units({ second = "reps" }: { second?: string }) {
  return (
    <View style={[g.setLine, { height: 9 }]}>
      <Text style={g.setNo}> </Text>
      <Text style={g.unit}>kg</Text>
      <Text style={g.unit}>{second}</Text>
    </View>
  );
}

function Moves({ st, title, block }: { st: S; title: string; block: NonNullable<MoveBlock> }) {
  return (
    <View style={[g.block, { backgroundColor: st.c.panel }]} wrap={false}>
      <View style={g.blockHead}>
        <Text style={st.s.h3}>
          {title}
          <Text style={{ color: st.c.pinkText }}>  about {block.minutes} min</Text>
        </Text>
        <WeekTicks />
      </View>
      <View style={g.moves}>
        {block.moves.map((m, i) => (
          <Text key={i} style={g.move}>
            <Text style={{ fontWeight: 700 }}>{m.name}</Text>
            {m.dose ? <Text style={{ color: st.c.muted }}>  {m.dose}</Text> : null}
          </Text>
        ))}
      </View>
    </View>
  );
}

function SessionSheet({ st, d, x }: { st: S; d: GymPlanData; x: GymPlanSession }) {
  const s = st.s;
  const line = { borderColor: st.c.line };
  const showInt = x.exercises.some((e) => e.intensifier);
  return (
    <Frame st={st} d={d}>
      <View style={g.sheetHead} wrap={false}>
        <Text style={[s.h1, { fontSize: 26, flexShrink: 1 }]}>{x.name}</Text>
        {x.days ? <Text style={s.chip}>{x.days}</Text> : null}
      </View>
      {x.warmup ? <Moves st={st} title="Warm-up" block={x.warmup} /> : null}

      <View style={{ marginTop: 10, marginBottom: 10 }}>
        {/* fixed: the headings show again if a long session runs onto a second page */}
        <View style={{ flexDirection: "row", alignItems: "flex-end", borderBottomWidth: 1.5, borderBottomColor: st.b.ACCENT, paddingBottom: 4 }} fixed>
          <Text style={[s.h3, g.cName]}>Main session</Text>
          {showInt ? <Text style={[s.th, g.cInt]}>Intensifier</Text> : null}
          {d.weeks.map((w, i) => (
            <View key={i} style={[g.cWeek, line]}>
              <Text style={[s.th, { color: st.c.fg, letterSpacing: 0.4 }]}>Week {i + 1}</Text>
              <View style={[g.setLine, { height: 12 }]}>
                <Text style={{ fontSize: 6.8, lineHeight: 1, color: st.c.muted }}>Date</Text>
                <View style={[g.write, { height: 10 }]} />
              </View>
              <Units />
            </View>
          ))}
        </View>
        {x.exercises.map((e, i) => (
          <View key={i} style={[g.row, { borderBottomColor: st.c.line }]} wrap={false}>
            <View style={[g.cName, { flexDirection: "row" }]}>
              <Text style={[s.label, { width: 19 }]}>{e.label}</Text>
              <View style={{ flexGrow: 1, flexBasis: 0 }}>
                {e.group ? <Text style={s.groupTag}>{e.group}</Text> : null}
                <Text style={s.exName}>{e.name}</Text>
                <Text style={{ fontSize: 8.8, fontWeight: 600, marginTop: 1 }}>
                  {e.sets} × {e.reps}
                </Text>
                <Text style={s.exNote}>{[e.effort, e.rest ? `Rest ${e.rest}` : null, e.tempo ? `Tempo ${e.tempo}` : null].filter(Boolean).join(" · ")}</Text>
                {e.buildUp ? (
                  <Text style={s.exNote}>
                    First: {e.buildUp} lighter build-up {e.buildUp === 1 ? "set" : "sets"}
                  </Text>
                ) : null}
                {e.notes ? <Text style={s.exNote}>{e.notes}</Text> : null}
              </View>
            </View>
            {showInt ? (
              <View style={g.cInt}>
                {e.intensifier ? (
                  <View style={s.intBox}>
                    <Text style={s.intText}>{e.intensifier}</Text>
                  </View>
                ) : null}
              </View>
            ) : null}
            {d.weeks.map((_, w) => (
              <View key={w} style={[g.cWeek, line]}>
                {e.timed ? <Units second="secs" /> : null}
                {Array.from({ length: e.sets }, (_x, n) => (
                  <View key={n} style={g.setLine}>
                    <Text style={[g.setNo, { color: st.c.muted }]}>{n + 1}</Text>
                    <View style={g.write} />
                    <View style={g.write} />
                  </View>
                ))}
              </View>
            ))}
          </View>
        ))}
      </View>

      {x.cooldown ? <Moves st={st} title="Cool-down" block={x.cooldown} /> : null}
      <View style={{ marginTop: 10 }} wrap={false}>
        <Text style={{ fontSize: 8.5, fontWeight: 700 }}>Notes</Text>
        <View style={{ borderBottomWidth: 0.75, borderBottomColor: INK, height: 16 }} />
      </View>
    </Frame>
  );
}

export function GymPlanPdf({ data: d }: { data: GymPlanData }) {
  const st = makeStyles("light", d.brand);
  return (
    <Document title={[d.planName, d.personName].filter(Boolean).join(" · ")} author={d.brand.BRAND_NAME} creator={d.brand.BRAND_NAME} producer={d.brand.BRAND_NAME} language="en-GB">
      <FrontPage st={st} d={d} />
      {d.sessions.map((x, i) => (
        <SessionSheet key={i} st={st} d={d} x={x} />
      ))}
    </Document>
  );
}
