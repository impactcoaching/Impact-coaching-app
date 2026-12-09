/* eslint-disable */
// Placeholder exercise animations (Adam OK'd these as placeholders, 2 Dec 2026 NZ): side-view silhouettes drawn as SVG,
// posed per exercise as a function of k (0 start, 1 end). Source and review sheets: project files previews/how-to-guides/animation.
// Impact exercise silhouettes: side-view stick-limb figures, posed per exercise as a function of k (0 start, 1 end).
// Figures face right. Lengths in px.
type Pt = number[];
type Hi = { p: string[]; s: string[] };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Joints = Record<string, any>;
const L = { torso: 110, ua: 62, fa: 58, th: 88, sh: 85 };
const NEAR = '#5b5b64', BODY = '#4a4a52', FAR = '#2f2f36', PINK = '#ff2e88', SOFT = 'rgba(255, 46, 136, .42)', KIT = '#26262c', KIT2 = '#1c1c21', METAL = '#77777e';
const R = (d: number) => (d * Math.PI) / 180;
const P = (p: Pt, l: number, a: number): Pt => [p[0] + l * Math.cos(R(a)), p[1] - l * Math.sin(R(a))];
const ang = (a: Pt, b: Pt) => (Math.atan2(-(b[1] - a[1]), b[0] - a[0]) * 180) / Math.PI;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const lp = (p: Pt, q: Pt, k: number): Pt => [lerp(p[0], q[0], k), lerp(p[1], q[1], k)];
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
/** Two-link IK from a to b; picks the joint on the side of `pref` (a direction vector). */
function ik(a: Pt, b: Pt, l1: number, l2: number, pref: Pt): Pt {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  let d = Math.hypot(dx, dy);
  d = Math.max(Math.abs(l1 - l2) + 0.01, Math.min(d, l1 + l2 - 0.01));
  const base = Math.atan2(dy, dx), c = Math.acos((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d));
  const s1: Pt = [a[0] + l1 * Math.cos(base - c), a[1] + l1 * Math.sin(base - c)];
  const s2: Pt = [a[0] + l1 * Math.cos(base + c), a[1] + l1 * Math.sin(base + c)];
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const sc = (s: Pt) => (s[0] - m[0]) * pref[0] + (s[1] - m[1]) * pref[1];
  return sc(s1) >= sc(s2) ? s1 : s2;
}
const line = (a: Pt, b: Pt, w: number, c: string) => `<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
function side(a: Pt, b: Pt, t0: number, t1: number, s: number, off: number): [Pt, Pt] {
  const dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1;
  const px = (dy / n) * s * off, py = (-dx / n) * s * off;
  return [[a[0] + dx * t0 + px, a[1] + dy * t0 + py], [a[0] + dx * t1 + px, a[1] + dy * t1 + py]];
}
const strip = (a: Pt, b: Pt, t0: number, t1: number, s: number, off: number, w: number, c: string) => { const [p, q] = side(a, b, t0, t1, s, off); return line(p, q, w, c); };
const foot = (ank: Pt, a = 0, c = BODY) => line(P(ank, 6, a + 180), P(ank, 26, a), 12, c);
const rect = (x: number, y: number, w: number, h: number, c = KIT, rx = 4) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${c}"/>`;
const plate = (p: Pt, r = 24) => `<circle cx="${p[0]}" cy="${p[1]}" r="${r}" fill="#1a1a1f" stroke="#55555c" stroke-width="3"/><circle cx="${p[0]}" cy="${p[1]}" r="5" fill="${METAL}"/>`;
const db = (p: Pt, a = 0) => line(P(p, 12, a + 90), P(p, 12, a - 90), 8, METAL) + `<circle cx="${P(p, 12, a + 90)[0]}" cy="${P(p, 12, a + 90)[1]}" r="9" fill="#55555c"/><circle cx="${P(p, 12, a - 90)[0]}" cy="${P(p, 12, a - 90)[1]}" r="9" fill="#55555c"/>`;
const kb = (p: Pt) => `<circle cx="${p[0]}" cy="${p[1] + 14}" r="15" fill="#55555c"/><circle cx="${p[0]}" cy="${p[1]}" r="7" fill="none" stroke="#55555c" stroke-width="4"/>`;
const cable = (a: Pt, b: Pt) => line(a, b, 2, '#55555c');
const floor = (y = 466) => line([40, y], [500, y], 2, KIT);

/** Draws a figure. J: joints {sh, hip, knee, ank, footA, el, hand, knee2, ank2, foot2A, el2, hand2, headTilt, curve}. hi: {primary:[], secondary:[]} */
function figure(J: Joints, hi: Hi) {
  const col = (m: string): string => (hi.p.includes(m) ? PINK : hi.s.includes(m) ? SOFT : '');
  let s = '';
  // far limbs
  if (J.knee2) s += line(J.knee2, J.ank2, 19, FAR) + line(J.hip, J.knee2, 26, FAR) + (J.noFoot2 ? '' : foot(J.ank2, J.foot2A ?? 0, FAR));
  if (J.el2) s += line(J.sh, J.el2, 16, FAR) + line(J.el2, J.hand2, 14, FAR);
  // near leg
  if (J.knee) {
    s += line(J.knee, J.ank, 20, BODY) + (J.noFoot ? '' : foot(J.ank, J.footA ?? 0));
    s += line(J.hip, J.knee, 27, BODY);
    if (col('quads')) s += strip(J.hip, J.knee, 0.18, 0.82, 1, 5, 12, col('quads'));
    if (col('hamstrings')) s += strip(J.hip, J.knee, 0.22, 0.85, -1, 5, 12, col('hamstrings'));
    if (col('calves')) s += strip(J.knee, J.ank, 0.15, 0.6, -1, 4, 11, col('calves'));
    if (col('adductors')) s += strip(J.hip, J.knee, 0.15, 0.6, 0, 0, 8, col('adductors'));
  }
  // torso (sh -> hip so "front" is +1)
  const mid = lp(J.sh, J.hip, 0.5);
  if (J.curve) {
    const dx = J.hip[0] - J.sh[0], dy = J.hip[1] - J.sh[1], n = Math.hypot(dx, dy);
    const c: Pt = [mid[0] - (dy / n) * J.curve, mid[1] + (dx / n) * J.curve];
    s += `<path d="M${J.sh[0]} ${J.sh[1]} Q${c[0]} ${c[1]} ${J.hip[0]} ${J.hip[1]}" stroke="${BODY}" stroke-width="36" fill="none" stroke-linecap="round"/>`;
    if (col('abs')) { const c2: Pt = [mid[0] - (dy / n) * (J.curve - 12), mid[1] + (dx / n) * (J.curve - 12)]; const a1 = side(J.sh, J.hip, 0.3, 0.3, 1, 12)[0], a2 = side(J.sh, J.hip, 0.9, 0.9, 1, 12)[0]; s += `<path d="M${a1[0]} ${a1[1]} Q${lp(c2, mid, 0.2)[0]} ${lp(c2, mid, 0.2)[1]} ${a2[0]} ${a2[1]}" stroke="${col('abs')}" stroke-width="10" fill="none" stroke-linecap="round"/>`; }
  } else {
    s += line(J.sh, J.hip, 36, BODY);
    if (col('chest')) s += strip(J.sh, J.hip, 0.12, 0.42, 1, 11, 12, col('chest'));
    if (col('upperchest')) s += strip(J.sh, J.hip, 0.06, 0.26, 1, 11, 12, col('upperchest'));
    if (col('abs')) s += strip(J.sh, J.hip, 0.5, 0.92, 1, 12, 10, col('abs'));
    if (col('upperback')) s += strip(J.sh, J.hip, 0.06, 0.36, -1, 11, 12, col('upperback'));
    if (col('lats')) s += strip(J.sh, J.hip, 0.22, 0.7, -1, 12, 14, col('lats'));
    if (col('lowerback')) s += strip(J.sh, J.hip, 0.66, 0.95, -1, 11, 11, col('lowerback'));
  }
  if (col('glutes')) { const g = side(J.sh, J.hip, 1, 1, -1, 9)[0]; s += `<circle cx="${g[0]}" cy="${g[1]}" r="18" fill="${col('glutes')}"/>`; }
  if (col('hipflexors')) { const g = side(J.sh, J.hip, 0.97, 0.97, 1, 10)[0]; s += `<circle cx="${g[0]}" cy="${g[1]}" r="8" fill="${col('hipflexors')}"/>`; }
  // head
  const hd = P(J.sh, 30, ang(J.hip, J.sh) + (J.headTilt ?? 0));
  s += `<circle cx="${hd[0]}" cy="${hd[1]}" r="17" fill="${BODY}"/>`;
  const dc = col('delts') || col('frontdelts') || col('sidedelts') || col('reardelts') || col('rotatorcuff');
  if (dc) s += `<circle cx="${J.sh[0]}" cy="${J.sh[1]}" r="12" fill="${dc}"/>`;
  if (J.behindArm) s += J.behindArm;
  // near arm
  if (J.el) {
    s += line(J.sh, J.el, 17, NEAR) + line(J.el, J.hand, 15, NEAR);
    if (col('biceps')) s += strip(J.sh, J.el, 0.2, 0.85, 1, 4, 8, col('biceps'));
    if (col('triceps')) s += strip(J.sh, J.el, 0.2, 0.85, -1, 4, 8, col('triceps'));
    if (col('forearms')) s += line(lp(J.el, J.hand, 0.15), lp(J.el, J.hand, 0.7), 8, col('forearms'));
  }
  return s;
}
// cycle: 1.2s move, 0.6s hold, 1.6s return, 0.6s rest = 4s
/** Drawn in Impact pink; swap in the coach's accent ("r, g, b" too) when showing it. */
export const tint = (svg: string, accent: string, accentRgb: string) =>
  accent === '#ff2e88' ? svg : svg.replaceAll('#ff2e88', accent).replaceAll('rgba(255, 46, 136,', `rgba(${accentRgb},`);

export function phase(t: number): [number, number] {
  const x = t % 4;
  if (x < 1.2) return [ease(x / 1.2), 0];
  if (x < 1.8) return [1, 1];
  if (x < 3.4) return [1 - ease((x - 1.8) / 1.6), 2];
  return [0, 3];
}
const H = (p: string[], s: string[] = []): Hi => ({ p, s });

// ---------------- exercises ----------------
export type Anim = { title: string; cue: string; labels: string[]; vb: string; fn: (k: number) => string };
export const EX: Record<string, Anim> = {};
const def = (key: string, title: string, cue: string, labels: string[], vb: string, fn: (k: number) => string) => (EX[key] = { title, cue, labels, vb, fn });

def('hipthrust', 'Hip thrust', 'Drive through heels, squeeze at the top', ['Drive up', 'Squeeze', 'Lower slowly', 'Reset'], '80 200 420 300', (k: number) => {
  const sh = [200, 372], hip = P(sh, L.torso, lerp(-28, 0, k)), ank = [396, 452];
  const knee = ik(hip, ank, L.th, L.sh, [0, -1]);
  const hand = [hip[0] - 4, hip[1] - 26], el = ik(sh, hand, L.ua, L.fa, [0, 1]);
  return floor() + rect(110, 384, 96, 16) + rect(120, 400, 10, 66, KIT2) + rect(186, 400, 10, 66, KIT2) +
    figure({ sh, hip, knee, ank, el, hand, headTilt: -12 }, H(['glutes'], ['hamstrings', 'quads'])) + plate([hip[0], hip[1] - 30], 22);
});
def('bridge', 'Glute bridge', 'Ribs down, squeeze your bum', ['Lift', 'Squeeze', 'Lower slowly', 'Reset'], '80 240 420 260', (k: number) => {
  const sh = [160, 446], hip = P(sh, L.torso, lerp(0, 24, k)), ank = [335, 452];
  const knee = ik(hip, ank, L.th, L.sh, [0, -1]);
  const hand = [276, 452], el = ik(sh, hand, L.ua, L.fa, [0, -1]);
  return floor() + figure({ sh, hip, knee, ank, el, hand, headTilt: -4 - lerp(0, 24, k) }, H(['glutes'], ['hamstrings']));
});
def('squat', 'Back squat', 'Sit down between your heels, chest up', ['Down', 'Hold depth', 'Drive up', 'Stand tall'], '120 110 360 380', (k: number) => {
  const ank = [300, 452], knee = P(ank, L.sh, lerp(90, 60, k)), hip = P(knee, L.th, lerp(95, 170, k)), toa = lerp(86, 57, k), sh = P(hip, L.torso, toa);
  const bar = P(sh, 13, toa + 100), hand = [bar[0] + 4, bar[1]], el = ik(sh, hand, L.ua, L.fa, [-1, 1]);
  return floor() + `<circle cx="${bar[0]}" cy="${bar[1]}" r="24" fill="none" stroke="#55555c" stroke-width="4"/><circle cx="${bar[0]}" cy="${bar[1]}" r="8" fill="${METAL}"/>` +
    figure({ sh, hip, knee, ank, el, hand, headTilt: -8 }, H(['quads', 'glutes'], ['adductors', 'hamstrings']));
});
def('goblet', 'Goblet squat', 'Elbows inside knees, chest up', ['Down', 'Hold depth', 'Drive up', 'Stand tall'], '120 110 360 380', (k: number) => {
  const ank = [300, 452], knee = P(ank, L.sh, lerp(90, 56, k)), hip = P(knee, L.th, lerp(95, 176, k)), toa = lerp(88, 72, k), sh = P(hip, L.torso, toa);
  const hand = P(P(sh, 30, toa + 180), 30, toa - 90), el = ik(sh, hand, L.ua, L.fa, [0, 1]);
  return floor() + figure({ sh, hip, knee, ank, el, hand, headTilt: -6 }, H(['quads', 'glutes'], ['adductors', 'abs'])) + db(hand, toa);
});
def('rdl', 'Romanian deadlift', 'Hips back, bar close to your legs', ['Hips back', 'Feel the stretch', 'Drive hips forward', 'Stand tall'], '120 110 360 380', (k: number) => {
  const ank = [300, 452], knee = P(ank, L.sh, 80), barY = lerp(296, 362, k), bx = lerp(308, 318, k), sh = [bx, barY - 118];
  const hip = ik(knee, sh, L.th, L.torso, [-1, 0]), hand = [bx, barY], el = lp(sh, hand, 0.52);
  return floor() + figure({ sh, hip, knee, ank, el: [el[0] - 2, el[1]], hand, headTilt: -14 }, H(['hamstrings', 'glutes'], ['lowerback', 'forearms'])) + plate([bx, barY], 24);
});
def('deadlift', 'Deadlift', 'Push the floor away, bar close', ['Push the floor away', 'Stand tall', 'Lower with control', 'Reset'], '120 110 360 380', (k: number) => {
  const ank = [300, 452], knee = P(ank, L.sh, lerp(76, 88, k)), barY = lerp(436, 292, k), sh = [lerp(332, 318, k), barY - lerp(140, 118, k)];
  const hip = ik(knee, sh, L.th, L.torso, [-1, 0]), hand = [318, barY], el = lp(sh, hand, 0.52);
  return floor() + figure({ sh, hip, knee, ank, el: [el[0] - 2, el[1]], hand, headTilt: -16 }, H(['glutes', 'hamstrings', 'lowerback'], ['quads', 'upperback', 'forearms'])) + plate([318, barY], 30);
});
def('swing', 'Kettlebell swing', 'Snap your hips, arms just go along', ['Snap hips', 'Float', 'Hike back', 'Hinge'], '120 110 380 380', (k: number) => {
  const ank = [300, 452], knee = P(ank, L.sh, lerp(76, 88, k)), hip = P(knee, L.th, lerp(128, 93, k)), toa = lerp(38, 87, k), sh = P(hip, L.torso, toa);
  const aa = lerp(-104, -2, k), hand = P(sh, 118, aa), el = P(sh, L.ua, aa);
  return floor() + figure({ sh, hip, knee, ank, el, hand, headTilt: -10 }, H(['glutes', 'hamstrings'], ['lowerback', 'forearms'])) + kb(hand);
});
def('backext', '45° back extension', 'Push your hips into the pad', ['Squeeze up', 'Straight line', 'Lower slowly', 'Stretch'], '100 140 400 340', (k: number) => {
  const ank = [190, 446], hip = P(ank, 172, 42), knee = lp(ank, hip, 0.5), ta = lerp(-50, 42, k), sh = P(hip, L.torso, ta);
  const hand = P(P(sh, 26, ta + 180), 24, ta - 90), el = ik(sh, hand, L.ua - 22, L.fa - 22, [Math.cos(R(ta - 90)), -Math.sin(R(ta - 90))]);
  const pad = P(hip, 20, 42 - 90);
  return floor() + line([150, 462], [210, 430], 14, KIT) + line([pad[0] - 20, pad[1] - 20], [pad[0] + 20, pad[1] + 20], 22, KIT) + line([pad[0] + 10, pad[1] + 10], [pad[0] + 60, 466], 10, KIT2) +
    figure({ sh, hip, knee, ank, footA: 42 + 90 - 40, el, hand, headTilt: 0 }, H(['glutes'], ['hamstrings', 'lowerback']));
});
def('kickback', 'Cable kickback', 'Hips square, squeeze at the back', ['Kick back', 'Squeeze', 'Return slowly', 'Reset'], '120 140 400 340', (k: number) => {
  const ank2 = [300, 452], hip = [296, 282], knee2 = lp(ank2, hip, 0.5), toa = 72, sh = P(hip, L.torso, toa);
  const la = lerp(-92, -148, k), ank = P(hip, 172, la), knee = P(hip, L.th, la - lerp(0, 4, k));
  const hand = [436, 268], el = ik(sh, hand, L.ua, L.fa, [0, 1]);
  return floor() + rect(440, 130, 26, 336, KIT) + cable(ank, [440, 448]) +
    figure({ sh, hip, knee, ank, footA: la + 90, knee2, ank2, el, hand, headTilt: -10 }, H(['glutes'], ['hamstrings']));
});
def('legpress', 'Leg press', 'Lower back stays on the seat', ['Lower', 'Hold depth', 'Press away', 'Reset'], '40 130 460 360', (k: number) => {
  const hip = [236, 392], sh = P(hip, L.torso, 142), ank = P(hip, lerp(166, 96, k), 38);
  const knee = ik(hip, ank, L.th, L.sh, [-0.5, -1]);
  const hand = [215, 410], el = ik(sh, hand, L.ua, L.fa, [0.3, 1]);
  const pl = P(ank, 14, 38);
  return line(P(hip, 20, 218), P(hip, 360, 38), 6, KIT2) + line(P(hip, 18, 232), P(sh, 30, 142), 24, KIT) + rect(186, 404, 80, 14) +
    line(P(pl, 55, 128), P(pl, 55, -52), 10, '#55555c') +
    figure({ sh, hip, knee, ank, footA: 128, el, hand, headTilt: 0 }, H(['quads', 'glutes'], ['adductors', 'hamstrings']));
});
def('hack', 'Hack squat', 'Back flat on the pad, knees follow toes', ['Down', 'Hold depth', 'Drive up', 'Reset'], '120 110 380 380', (k: number) => {
  const ank = [340, 446], ta = 112, top = [278, 286], hip = P(top, lerp(0, 82, k), ta - 180), sh = P(hip, L.torso, ta);
  const knee = ik(hip, ank, L.th, L.sh, [1, -1]);
  const hand = P(sh, 20, ta - 60), el = ik(sh, hand, 40, 40, [1, 0]);
  const back = (p: Pt) => P(p, 26, ta + 90);
  return line([300, 466], [470, 420], 12, KIT) + line(P(top, 160, ta), P(top, 140, ta - 180), 6, KIT2) +
    line(back(P(hip, 10, ta - 180)), back(P(sh, 10, ta)), 18, KIT) +
    figure({ sh, hip, knee, ank, footA: 15, el, hand, headTilt: 0 }, H(['quads'], ['glutes', 'adductors']));
});
def('legext', 'Leg extension', 'Squeeze at the top, slow down', ['Straighten', 'Squeeze', 'Lower slowly', 'Reset'], '120 160 400 320', (k: number) => {
  const hip = [250, 382], knee = [338, 382], sh = P(hip, L.torso, 98), sa = lerp(-100, -6, k), ank = P(knee, L.sh, sa);
  const hand = [262, 396], el = ik(sh, hand, L.ua, L.fa, [1, 0]);
  return rect(200, 394, 140, 16) + rect(206, 270, 18, 130) + rect(262, 410, 14, 56, KIT2) + floor() + `<circle cx="${P(ank, 10, sa - 90)[0]}" cy="${P(ank, 10, sa - 90)[1]}" r="10" fill="${KIT}"/>` +
    figure({ sh, hip, knee, ank, footA: sa + 90, el, hand, headTilt: -4 }, H(['quads']));
});
def('lyingcurl', 'Lying leg curl', 'Hips down, slow on the way down', ['Curl', 'Squeeze', 'Lower slowly', 'Reset'], '60 230 440 250', (k: number) => {
  const hip = [240, 392], sh = [350, 392], knee = P(hip, L.th, 182), sa = lerp(182, 78, k), ank = P(knee, L.sh, sa);
  const hand = [414, 404], el = ik(sh, hand, L.ua, L.fa, [0, 1]);
  return rect(130, 406, 300, 16) + rect(160, 422, 14, 44, KIT2) + rect(380, 422, 14, 44, KIT2) + floor() + `<circle cx="${P(ank, 10, sa - 90)[0]}" cy="${P(ank, 10, sa - 90)[1]}" r="10" fill="${KIT}"/>` +
    figure({ sh, hip, knee, ank, footA: sa + 90, el, hand, headTilt: -14 }, H(['hamstrings'], ['calves']));
});
def('seatedcurl', 'Seated leg curl', 'Thigh pad snug, full squeeze', ['Curl', 'Squeeze', 'Return slowly', 'Reset'], '120 160 400 320', (k: number) => {
  const hip = [250, 382], knee = [338, 382], sh = P(hip, L.torso, 100), sa = lerp(-8, -108, k), ank = P(knee, L.sh, sa);
  const hand = [262, 396], el = ik(sh, hand, L.ua, L.fa, [1, 0]);
  return rect(200, 394, 140, 16) + rect(206, 270, 18, 130) + rect(262, 410, 14, 56, KIT2) + floor() + line([300, 360], [345, 360], 14, KIT) + `<circle cx="${P(ank, 10, sa + 90)[0]}" cy="${P(ank, 10, sa + 90)[1]}" r="10" fill="${KIT}"/>` +
    figure({ sh, hip, knee, ank, footA: sa + 90, el, hand, headTilt: -4 }, H(['hamstrings'], ['calves']));
});
def('bss', 'Bulgarian split squat', 'Straight down, front foot does the work', ['Down', 'Hold', 'Drive up', 'Reset'], '110 110 380 380', (k: number) => {
  const ank = [338, 452], ank2 = [178, 392], hip = [lerp(292, 286, k), lerp(298, 372, k)], toa = lerp(84, 76, k), sh = P(hip, L.torso, toa);
  const knee = ik(hip, ank, L.th, L.sh, [1, 0]), knee2 = ik(hip, ank2, L.th, L.sh, [0, 1]);
  const hand = [sh[0] + 4, sh[1] + 118], el = lp(sh, hand, 0.52);
  return floor() + rect(130, 404, 90, 16) + rect(140, 420, 10, 46, KIT2) + rect(200, 420, 10, 46, KIT2) +
    figure({ sh, hip, knee, ank, knee2, ank2, foot2A: 170, el, hand, headTilt: -8 }, H(['quads', 'glutes'], ['adductors', 'hamstrings'])) + db(hand, 0);
});
def('splitsquat', 'Split squat', 'Straight down, stay tall', ['Down', 'Hold', 'Drive up', 'Reset'], '110 110 380 380', (k: number) => {
  const ank = [340, 452], ank2 = [196, 444], hip = [lerp(276, 272, k), lerp(292, 362, k)], toa = 87, sh = P(hip, L.torso, toa);
  const knee = ik(hip, ank, L.th, L.sh, [1, 0]), knee2 = ik(hip, ank2, L.th, L.sh, [0, 1]);
  const hand = [sh[0] + 2, sh[1] + 118], el = lp(sh, hand, 0.52);
  return floor() + figure({ sh, hip, knee, ank, knee2, ank2, foot2A: 20, el, hand, headTilt: -6 }, H(['quads', 'glutes'], ['adductors'])) + db(hand, 0);
});
def('stepup', 'Step-up', 'Front foot does the work', ['Step up', 'Stand tall', 'Step down slowly', 'Reset'], '120 80 380 400', (k: number) => {
  const ank = [346, 398], hip = [lerp(292, 336, k), lerp(322, 232, k)], toa = lerp(78, 88, k), sh = P(hip, L.torso, toa);
  const knee = ik(hip, ank, L.th, L.sh, [1, 0]);
  const ank2 = k < 0.5 ? lp([250, 452], [300, 420], k * 2) : lp([300, 420], [322, 396], (k - 0.5) * 2), knee2 = ik(hip, ank2, L.th, L.sh, [1, 0]);
  const hand = [sh[0] + 4, sh[1] + 118], el = lp(sh, hand, 0.52);
  return floor() + rect(300, 410, 120, 56) + figure({ sh, hip, knee, ank, knee2, ank2, el, hand, headTilt: -8 }, H(['quads', 'glutes'], [])) + db(hand, 0);
});
def('calf', 'Standing calf raise', 'Full stretch, pause at the top', ['Rise', 'Pause', 'Lower slowly', 'Stretch'], '160 80 300 400', (k: number) => {
  const toe = [334, 430], ank = P(toe, 26, lerp(200, 128, k)), knee = [ank[0], ank[1] - L.sh], hip = [ank[0] - 2, knee[1] - L.th], sh = [hip[0] + 2, hip[1] - L.torso];
  const hand = [sh[0] + 12, sh[1] - 4], el = ik(sh, hand, L.ua, L.fa, [1, 1]);
  return floor() + rect(328, 436, 80, 30) + rect(sh[0] - 30, sh[1] - 22, 60, 14) +
    figure({ sh, hip, knee, ank, footA: ang(ank, toe), el, hand, headTilt: -4 }, H(['calves']));
});
def('pulldown', 'Lat pulldown', 'Elbows to your back pockets', ['Pull', 'Squeeze', 'Arms up slowly', 'Full stretch'], '130 40 340 460', (k: number) => {
  const hip = [300, 380], toa = lerp(96, 106, k), sh = P(hip, L.torso, toa), knee = [388, 372], ank = [392, 458];
  const hand = [lerp(sh[0] + 14, sh[0] + 26, k), lerp(sh[1] - 116, sh[1] + 12, k)], el = ik(sh, hand, L.ua, L.fa, [-1, 1]);
  return rect(250, 392, 100, 14) + rect(292, 406, 12, 70, KIT2) + rect(362, 346, 44, 16, KIT, 8) + cable(hand, [hand[0], 60]) + `<circle cx="${hand[0]}" cy="56" r="10" fill="${KIT}"/>` +
    figure({ sh, hip, knee, ank, el, hand, headTilt: -14 }, H(['lats'], ['upperback', 'biceps'])) + `<circle cx="${hand[0]}" cy="${hand[1]}" r="7" fill="#9a9aa2"/>`;
});
def('row', 'Seated cable row', 'Sit tall, elbows back', ['Row', 'Squeeze', 'Reach slowly', 'Stretch'], '100 150 420 330', (k: number) => {
  const hip = [220, 414], toa = lerp(76, 94, k), sh = P(hip, L.torso, toa), ank = [392, 400], knee = ik(hip, ank, L.th, L.sh, [0, -1]);
  const hand = lp([sh[0] + 112, sh[1] + 30], P(P(hip, 48, toa), 30, toa - 90), k), el = ik(sh, hand, L.ua, L.fa, [-1, 0.6]);
  return rect(160, 426, 140, 14) + rect(212, 440, 12, 26, KIT2) + floor() + rect(404, 360, 16, 106) + cable(hand, [408, 392]) +
    figure({ sh, hip, knee, ank, footA: 80, el, hand, headTilt: -4 }, H(['upperback', 'lats'], ['biceps'])) + `<circle cx="${hand[0]}" cy="${hand[1]}" r="7" fill="#9a9aa2"/>`;
});
def('dbrow', 'One-arm dumbbell row', 'Elbow to your back pocket', ['Row', 'Squeeze', 'Lower slowly', 'Stretch'], '100 180 420 300', (k: number) => {
  const hip = [236, 318], sh = [344, 330], ank = [196, 452], knee = ik(hip, ank, L.th, L.sh, [1, 0]);
  const knee2 = [250, 400], ank2 = [168, 404], hand2 = [372, 400], el2 = ik(sh, hand2, L.ua, L.fa, [1, 0]);
  const hand = lp([344, 448], [296, 352], k), el = ik(sh, hand, L.ua, L.fa, [-0.3, -1]);
  return floor() + rect(150, 412, 250, 14) + rect(170, 426, 12, 40, KIT2) + rect(370, 426, 12, 40, KIT2) +
    figure({ sh, hip, knee, ank, knee2, ank2, noFoot2: true, el2, hand2, el, hand, headTilt: 10 }, H(['lats', 'upperback'], ['biceps'])) + db(hand, 0);
});
def('bench', 'Dumbbell bench press', 'Shoulder blades back, elbows at 45', ['Press', 'Top', 'Lower slowly', 'Stretch'], '90 160 420 320', (k: number) => {
  const sh = [196, 376], hip = [306, 376], ank = [372, 452], knee = ik(hip, ank, L.th, L.sh, [0, -1]);
  const hand = lp([206, 352], [198, 262], k), el = ik(sh, hand, L.ua, L.fa, [0.2, 1]);
  return floor() + rect(140, 390, 200, 16) + rect(160, 406, 12, 60, KIT2) + rect(310, 406, 12, 60, KIT2) +
    figure({ sh, hip, knee, ank, footA: 0, el, hand, headTilt: 0 }, H(['chest'], ['triceps', 'delts'])) + db(hand, 0);
});
def('ohp', 'Seated shoulder press', 'Ribs down, press to lockout', ['Press', 'Lockout', 'Lower slowly', 'Reset'], '140 60 340 420', (k: number) => {
  const hip = [262, 384], sh = P(hip, L.torso, 92), knee = [350, 384], ank = [352, 458];
  const hand = lp([sh[0] + 14, sh[1] - 8], [sh[0] + 6, sh[1] - 116], k), el = ik(sh, hand, L.ua, L.fa, [0.4, 1]);
  return rect(220, 396, 100, 14) + rect(220, 260, 16, 140) + rect(262, 410, 12, 56, KIT2) + floor() +
    figure({ sh, hip, knee, ank, el, hand, headTilt: -2 }, H(['delts'], ['triceps'])) + db(hand, 0);
});
def('curl', 'Dumbbell curl', 'Elbows pinned, slow on the way down', ['Curl', 'Squeeze', 'Lower slowly', 'Reset'], '160 80 300 400', (k: number) => {
  const ank = [300, 452], knee = [300, 367], hip = [300, 279], sh = [300, 169], el = [304, 230], hand = P(el, L.fa, lerp(-86, 96, k));
  return floor() + figure({ sh, hip, knee, ank, el, hand, headTilt: -4 }, H(['biceps'], ['forearms'])) + db(hand, lerp(-86, 96, k) + 90);
});
def('pushdown', 'Rope pushdown', 'Elbows still, spread the rope', ['Push down', 'Squeeze', 'Return slowly', 'Reset'], '160 40 320 440', (k: number) => {
  const ank = [292, 452], knee = [294, 367], hip = [292, 279], sh = P(hip, L.torso, 82), el = [sh[0] + 2, sh[1] + 62], fa = lerp(28, -86, k), hand = P(el, L.fa, fa);
  return floor() + rect(380, 50, 22, 416) + cable(hand, [382, 64]) +
    figure({ sh, hip, knee, ank, el, hand, headTilt: -8 }, H(['triceps'])) + `<circle cx="${hand[0]}" cy="${hand[1]}" r="6" fill="#9a9aa2"/>`;
});
def('pushup', 'Push-up', 'Body straight, chest to the floor', ['Lower', 'Bottom', 'Push up', 'Top'], '90 220 420 260', (k: number) => {
  const toe = [138, 452], a = lerp(23.5, 8, k), hip = P(toe, 172, a), sh = P(hip, L.torso, a), ank = P(toe, 8, a), knee = lp(ank, hip, 0.5);
  const hand = [388, 452], el = ik(sh, hand, L.ua, L.fa, [-1, -0.4]);
  return floor() + figure({ sh, hip, knee, ank, footA: a - 80, el, hand, headTilt: -10 }, H(['chest'], ['triceps', 'delts', 'abs']));
});
def('cablecrunch', 'Cable crunch', 'Round your spine, hips still', ['Crunch', 'Squeeze', 'Return slowly', 'Stretch'], '120 40 360 440', (k: number) => {
  const knee = [300, 452], ank = [214, 454], hip = [300, 366], toa = lerp(98, 40, k), sh = P(hip, L.torso - lerp(0, 8, k), toa);
  const hand = P(P(sh, 16, toa + 90), 10, toa), el = ik(sh, hand, L.ua - 10, L.fa - 10, [1, -0.3]);
  return floor() + rect(400, 40, 22, 426) + cable(hand, [404, 54]) +
    figure({ sh, hip, knee, ank, noFoot: true, el, hand, headTilt: lerp(-10, -30, k), curve: lerp(0, 22, k) }, H(['abs']));
});
def('hkr', 'Hanging knee raise', 'No swinging, curl your hips', ['Knees up', 'Squeeze', 'Lower slowly', 'Hang'], '160 40 300 460', (k: number) => {
  const hand = [304, 76], sh = [300, 192], el = lp(sh, hand, 0.52), hip = P(sh, L.torso, lerp(-90, -78, k)), ta = lerp(-92, 18, k), knee = P(hip, L.th, ta), ank = P(knee, L.sh, lerp(-92, -74, k));
  return line([200, 72], [400, 72], 8, METAL) + figure({ sh, hip, knee, ank, footA: lerp(-10, 10, k), el: [el[0] - 2, el[1]], hand, headTilt: -4 }, H(['abs'], ['hipflexors']));
});


/** Library names that each animation fits. Anything not listed shows the written guide only. */
const NAMES: Record<string, string[]> = {
  hipthrust: ["Barbell hip thrust", "Dumbbell hip thrust", "Smith machine hip thrust", "Machine hip thrust", "Kettlebell hip thrust", "Hip thrust (constant tension)", "Hip thrust (pause at top)", "Banded hip thrust", "Hip thrust (bands only)", "Cable hip thrust", "Kas glute bridge", "Machine glute bridge"],
  bridge: ["Glute bridge", "Barbell glute bridge", "Dumbbell glute bridge", "Banded glute bridge", "Smith machine glute bridge", "Banded glute bridge abduction"],
  rdl: ["Romanian deadlift", "Dumbbell Romanian deadlift", "Kettlebell Romanian deadlift", "Smith machine Romanian deadlift", "Barbell Romanian deadlift (pause below knee)", "Glute-focused Romanian deadlift (wide stance)", "Stiff-leg deadlift", "Snatch-grip Romanian deadlift", "Snatch-grip Romanian deadlift (hamstrings)", "Deficit Romanian deadlift", "Banded Romanian deadlift", "Landmine Romanian deadlift"],
  deadlift: ["Conventional deadlift", "Deficit deadlift", "Trap bar deadlift", "Kettlebell deadlift"],
  swing: ["Kettlebell swing", "Kettlebell swing (single arm)"],
  backext: ["45° back extension", "45° back extension (weighted)", "Glute-focused back extension", "45° back extension (hamstring focus)", "Back extension", "Back extension (banded)", "Hyperextension (45°, back focus)"],
  kickback: ["Cable kickback", "Cable glute kickback (straight leg)", "Cable hip extension (standing)", "Cable kickback (45 degrees)", "Banded kickback", "Smith machine standing kickback"],
  lyingcurl: ["Lying leg curl", "Lying leg curl (hips up)", "Single-leg lying leg curl", "Prone cable leg curl", "Dumbbell leg curl", "Banded leg curl"],
  squat: ["Barbell back squat", "Smith machine squat", "Pause back squat", "High-bar pause squat", "Safety bar squat", "Heel-elevated barbell squat", "Heel-elevated Smith machine squat", "Smith machine squat (feet forward)", "Banded squat"],
  goblet: ["Goblet squat", "Kettlebell goblet squat", "Heel-elevated goblet squat", "Heel-elevated dumbbell squat", "Cyclist squat", "Bodyweight squat"],
  legpress: ["Leg press", "Leg press (feet low)", "Leg press (wide stance)", "Narrow-stance leg press", "Glute-focused leg press (high and wide)", "Single-leg leg press", "Leg press (single leg, high foot)", "Horizontal leg press"],
  hack: ["Hack squat", "Pause hack squat", "Hack squat (narrow stance)", "Pendulum squat", "Pendulum squat (pause)", "Glute-focused hack squat (feet high)"],
  legext: ["Leg extension", "Leg extension (pause at top)", "Single-leg leg extension", "Leg extension (toes out)", "Banded leg extension"],
  seatedcurl: ["Seated leg curl", "Seated leg curl (toes pointed)", "Single-leg seated leg curl", "Seated leg curl (lean forward)"],
  bss: ["Bulgarian split squat", "Goblet Bulgarian split squat", "Deficit Bulgarian split squat", "Bulgarian split squat (glute bias, lean forward)"],
  splitsquat: ["Dumbbell split squat", "Split squat (bodyweight)", "Front-foot-elevated split squat (dumbbell)"],
  stepup: ["Step-up", "Glute-focused step-up", "High step-up (glute bias)", "Barbell step-up"],
  calf: ["Standing calf raise machine", "Standing calf raise", "Smith machine calf raise", "Barbell calf raise", "Bodyweight calf raise", "Calf raise on step (pause)", "Single-leg calf raise"],
  pulldown: ["Lat pulldown", "Wide-grip lat pulldown", "Neutral-grip lat pulldown", "Close-grip lat pulldown", "Reverse-grip lat pulldown", "Lat pulldown (V-bar)", "Behind-the-neck lat pulldown", "Machine lat pulldown (plate-loaded)", "Single-arm lat pulldown", "Lat pulldown (rope)"],
  row: ["Seated cable row", "Close-grip seated cable row (V-bar)", "Wide-grip seated cable row", "Underhand seated cable row", "Seated cable row (wide bar)", "Seated cable row (rope)", "Resistance band seated row"],
  dbrow: ["One-arm dumbbell row", "Single-arm dumbbell row (lat bias)", "Dumbbell row on bench (two points)", "Kroc row", "Kettlebell row"],
  bench: ["Dumbbell bench press", "Neutral-grip dumbbell press", "Close-grip dumbbell press", "Squeeze press (dumbbell)", "Hex press", "Single-arm dumbbell press"],
  ohp: ["Seated dumbbell shoulder press", "Seated Arnold press", "Arnold press", "Seated barbell overhead press", "Smith machine shoulder press", "Behind-the-neck press (Smith)"],
  curl: ["Dumbbell curl", "Alternating dumbbell curl", "Hammer curl", "Kettlebell curl", "Banded curl", "Resistance band hammer curl", "Zottman curl", "Cross-body hammer curl", "Waiter curl"],
  pushdown: ["Rope pushdown", "Straight-bar pushdown", "V-bar pushdown", "Single-arm cable pushdown", "Reverse-grip pushdown", "Single-arm reverse-grip pushdown", "Banded triceps pushdown"],
  pushup: ["Push-up", "Wide push-up", "Banded push-up", "Deficit push-up"],
  cablecrunch: ["Cable crunch", "Kneeling cable crunch (rope)"],
  hkr: ["Hanging knee raise", "Weighted captain's chair knee raise", "Captain's chair knee raise"],
};
const BY_NAME = new Map<string, Anim>();
Object.entries(NAMES).forEach(([k, names]) => names.forEach((n) => EX[k] && BY_NAME.set(n.toLowerCase(), EX[k])));

/** The placeholder animation for an exercise, if there is one. */
export const animFor = (name: string): Anim | null => BY_NAME.get(name.trim().toLowerCase()) ?? null;
