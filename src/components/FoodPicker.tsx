"use client";

import { createPortal } from "react-dom";

import { useEffect, useMemo, useState, useTransition } from "react";
import { saveFood, searchCatalogue, searchSupermarket } from "@/app/actions/nutrition";
import { amountText, cookedText, energyText, forGrams, suggestSwaps, swapMacroWord, unitGrams, unitWord, type Diet, type Food, type FoundFood } from "@/lib/nutrition";
import { NumField } from "./NumField";
import { searchOff } from "@/lib/openfoodfacts";
import { BarcodeScanner } from "./BarcodeScanner";
import { Icon } from "./Icons";

type Picked = Food | FoundFood;

const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));
// UPC (US) and EAN (UK, NZ, AU) codes for the same packet can differ by leading zeros.
const sameCode = (a: string | null, b: string) => !!a && a.replace(/^0+/, "") === b.replace(/^0+/, "");
const label = (f: Picked) => (f.brand ? `${f.name} · ${f.brand}` : f.name);

/**
 * Side panel to find a food and choose how much. Searches the app's own foods as you type,
 * and the supermarket database (Open Food Facts) when you press the button.
 */
export function FoodPicker({
  title,
  foods,
  recent = [],
  country,
  kj,
  confirmLabel = "Add",
  startGrams,
  swapFrom,
  onPick,
  onClose,
  onSaved,
}: {
  title: string;
  foods: Food[];
  recent?: Food[];
  country: string | null;
  kj: boolean;
  confirmLabel?: string;
  /** Work out a starting amount for the chosen food (used for swaps). */
  startGrams?: (f: Food) => number;
  /** When swapping a plan food: suggest good alternatives for it. */
  swapFrom?: { food: Food; grams: number; diet: Diet; allergies?: string[] };
  onPick: (food: Food, grams: number) => Promise<{ error?: string } | void> | void;
  onClose: () => void;
  onSaved?: (food: Food) => void;
}) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<FoundFood[] | null>(null);
  const [chosen, setChosen] = useState<Picked | null>(null);
  const [grams, setGrams] = useState("100");
  /** Counted foods (eggs, slices…) are picked by number unless they'd rather weigh them. */
  const [byWeight, setByWeight] = useState(false);
  const [own, setOwn] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [ownCode, setOwnCode] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const [match, setMatch] = useState<"macro" | "kcal">("macro");
  // The food catalogue (NZ supermarket and NZ generic foods), searched on our server as you type.
  const [cat, setCat] = useState<{ q: string; foods: FoundFood[] } | null>(null);

  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) return;
    let live = true;
    const timer = setTimeout(async () => {
      const foods = await searchCatalogue(t, country).catch(() => [] as FoundFood[]);
      if (live) setCat({ q: t, foods });
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q, country]);


  const ideas = useMemo(
    () => (swapFrom ? suggestSwaps(swapFrom.food, swapFrom.grams, foods, { diet: swapFrom.diet, country, match, allergies: swapFrom.allergies }) : []),
    [swapFrom, foods, country, match],
  );

  const results = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return recent.length ? recent : foods.slice(0, 30);
    const code = t.replace(/\s/g, "");
    if (/^\d{8,14}$/.test(code)) return foods.filter((f) => sameCode(f.barcode, code)).slice(0, 5);
    const words = t.split(/\s+/);
    return foods.filter((f) => words.every((w) => label(f).toLowerCase().includes(w))).slice(0, 40);
  }, [q, foods, recent]);

  // Leave out catalogue foods already saved in the app (same barcode, or same name and brand).
  const catFoods = useMemo(() => {
    if (!cat || cat.q !== q.trim()) return [];
    const have = new Set(results.map((f) => `${f.name}|${f.brand ?? ""}`.toLowerCase()));
    return cat.foods.filter((c) => !have.has(`${c.name}|${c.brand ?? ""}`.toLowerCase()) && !(c.barcode && results.some((f) => sameCode(f.barcode, c.barcode!))));
  }, [cat, q, results]);

  function choose(f: Picked, exact?: number) {
    setChosen(f);
    setMsg(null);
    setByWeight(false);
    const g = exact ?? (f.id && startGrams ? startGrams(f as Food) : (f.serving_g ?? 100));
    setGrams(String(unitGrams(f) ? Math.round(Number(g) * 10) / 10 : Math.round(Number(g))));
  }

  // Search from the phone first (its own rate limit), then via our server.
  async function lookUp(query: string) {
    let r = await searchOff(query.trim(), country);
    if (r.error) {
      const viaServer = await searchSupermarket(query, country);
      if (!viaServer.error || viaServer.foods.length) r = viaServer;
      // Show both codes (phone and server) so a failure can be traced.
      else
        r = {
          foods: [],
          error: `${viaServer.error.replace(/\s*\(.*\)$/, "")} (phone: ${r.error.match(/\((.*)\)$/)?.[1] ?? "?"}; server: ${viaServer.error.match(/\((.*)\)$/)?.[1] ?? "?"})`,
        };
    }
    return r;
  }

  /** A scanned barcode: the app's own foods first, then the supermarket database, else add it from the label. */
  function scanned(code: string) {
    setScanning(false);
    setQ(code);
    setFound(null);
    setMsg(null);
    const mine = foods.find((f) => sameCode(f.barcode, code));
    if (mine) return choose(mine);
    start(async () => {
      const inCat = (await searchCatalogue(code, null).catch(() => [] as FoundFood[]))[0];
      if (inCat) return choose(inCat);
      const r = await lookUp(code);
      if (r.foods.length) return choose(r.foods[0]);
      if (r.error) return setMsg(`${r.error} You can scan again in a minute, or add it from the label.`);
      setOwnCode(code);
      setOwn(true);
    });
  }

  function addOwn() {
    const code = q.replace(/\s/g, "");
    setOwnCode(/^\d{8,14}$/.test(code) ? code : null);
    setOwn(true);
  }

  function searchShops() {
    setMsg(null);
    start(async () => {
      const r = await lookUp(q);
      setFound(r.foods);
      if (r.error) setMsg(r.error);
      else if (!r.foods.length) setMsg("Nothing found. Try fewer words, or add it yourself from the label.");
    });
  }

  function confirm() {
    const g = num(grams);
    if (!chosen || !g || g <= 0 || g > 5000) return setMsg(per ? "Enter how many." : "Enter an amount in grams.");
    start(async () => {
      let food = chosen as Food;
      if (!chosen.id) {
        const { id: _id, owner_id: _o, ...rest } = chosen;
        void _id;
        void _o;
        const r = await saveFood({ ...rest, source: chosen.source === "foodfiles" ? "foodfiles" : "off" });
        if (r.error || !r.food) return setMsg(r.error ?? "Couldn't save that food.");
        food = r.food;
        onSaved?.(food);
      }
      const res = await onPick(food, g);
      if (res && res.error) setMsg(res.error);
    });
  }

  const preview = chosen && num(grams) ? forGrams(chosen, num(grams)!) : null;
  const per = chosen && !byWeight ? unitGrams(chosen) : null;

  return createPortal(
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="panel" role="dialog" aria-label={title}>
        <div className="panel-head">
          <h2>{own ? "Add your own food" : chosen ? "How much?" : title}</h2>
          <button className="iconbtn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        {own ? (
          <OwnFood
            initialName={ownCode ? "" : q}
            barcode={ownCode}
            onCancel={() => setOwn(false)}
            onSaved={(f) => {
              onSaved?.(f);
              setOwn(false);
              choose(f);
            }}
          />
        ) : chosen ? (
          <>
            <div className="bx">
              <b>{label(chosen)}</b>
              <span className="muted small">
                Per 100 g: {energyText(Number(chosen.kcal), kj)} · P {Number(chosen.protein_g)} · C {Number(chosen.carbs_g)} · F {Number(chosen.fat_g)}
                {chosen.sodium_mg != null ? ` · sodium ${Math.round(Number(chosen.sodium_mg))} mg` : ""}
              </span>
            </div>
            {per ? (
              <label className="field">
                <span>How many {unitWord(chosen.unit_name!, 2)}?</span>
                <NumField
                  className="ctl num"
                  decimal
                  min={0}
                  autoFocus
                  value={num(grams) != null ? Math.round((num(grams)! / per) * 100) / 100 : null}
                  onValue={(n) => setGrams(n == null ? "" : String(Math.round(n * per * 10) / 10))}
                />
                <span className="muted small">
                  {num(grams) ? `${num(grams)} g · ` : ""}
                  <button type="button" className="link small" onClick={() => setByWeight(true)}>
                    Weigh it instead
                  </button>
                </span>
              </label>
            ) : (
              <label className="field">
                <span>Amount in grams{chosen.cooked_ratio ? ", weighed raw" : ""}</span>
                <input className="ctl num" inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value)} autoFocus />
                {cookedText(chosen, num(grams) ?? 0) ? <span className="muted small">{cookedText(chosen, num(grams) ?? 0)}</span> : null}
                {unitGrams(chosen) && num(grams) ? <span className="muted small">{amountText(chosen, num(grams)!)}</span> : null}
              </label>
            )}
            {per ? (
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                {[1, 2, 3, 4].map((m) => (
                  <button key={m} className="mini" onClick={() => setGrams(String(Math.round(per * m * 10) / 10))}>
                    {m} {unitWord(chosen.unit_name!, m)}
                  </button>
                ))}
              </div>
            ) : chosen.serving_g ? (
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                {[0.5, 1, 2].map((m) => (
                  <button key={m} className="mini" onClick={() => setGrams(String(Math.round(Number(chosen.serving_g) * m)))}>
                    {m === 1 ? "" : `${m} × `}
                    {chosen.serving_name || "1 serving"} ({Math.round(Number(chosen.serving_g) * m)} g)
                  </button>
                ))}
              </div>
            ) : null}
            {preview ? (
              <p className="alert ok small" style={{ margin: 0 }}>
                {energyText(preview.kcal, kj)} · Protein {preview.protein_g} g · Carbs {preview.carbs_g} g · Fat {preview.fat_g} g
                {chosen.sodium_mg != null ? ` · Sodium ${preview.sodium_mg} mg` : ""}
              </p>
            ) : null}
            {msg ? <p className="alert error small">{msg}</p> : null}
            <div className="row" style={{ gap: 8 }}>
              <button className="btn" onClick={() => setChosen(null)}>
                Back
              </button>
              <button className="btn primary" onClick={confirm} disabled={busy}>
                {busy ? "Saving…" : confirmLabel}
              </button>
            </div>
          </>
        ) : (
          <>
            {swapFrom ? (
              <div className="swap-ideas">
                <span className="eyebrow">Recommended swaps</span>
                <span className="muted small">
                  For {swapFrom.food.name}, {amountText(swapFrom.food, swapFrom.grams)}
                  {cookedText(swapFrom.food, swapFrom.grams) ? ` (${cookedText(swapFrom.food, swapFrom.grams)})` : ""} · {energyText(forGrams(swapFrom.food, swapFrom.grams).kcal, kj)} ·{" "}
                  {forGrams(swapFrom.food, swapFrom.grams).protein_g} g protein
                </span>
                {ideas.length ? (
                  <>
                    <div className="row" style={{ gap: 8 }} role="group" aria-label="What to keep the same">
                      <button className={`mini${match === "macro" ? " pink" : ""}`} aria-pressed={match === "macro"} onClick={() => setMatch("macro")}>
                        Same {swapMacroWord(swapFrom.food)}
                      </button>
                      <button className={`mini${match === "kcal" ? " pink" : ""}`} aria-pressed={match === "kcal"} onClick={() => setMatch("kcal")}>
                        Same calories
                      </button>
                    </div>
                    <div className="picker-list">
                      {ideas.slice(0, 2).map((i) => (
                        <button key={i.food.id} className="pick" onClick={() => choose(i.food, i.grams)}>
                          <span>
                            <b>{label(i.food)}</b>
                            <small>
                              {amountText(i.food, i.grams)}{cookedText(i.food, i.grams) ? ` · ${cookedText(i.food, i.grams)}` : ""} · {energyText(i.kcal, kj)} · {i.protein_g} g protein
                            </small>
                          </span>
                          <span className={`chip${Math.abs(i.diff) <= 15 ? " pink" : ""}`}>
                            {Math.abs(i.diff) <= 15 ? "About the same" : `${Math.abs(i.diff)} kcal ${i.diff > 0 ? "more" : "less"}`}
                          </span>
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <span className="muted small">No ready-made swaps for this one.</span>
                )}
                <span className="eyebrow" style={{ marginTop: 6 }}>
                  Or search for another food
                </span>
              </div>
            ) : null}
            <div className="row" style={{ gap: 8 }}>
              <input
                className="ctl"
                style={{ flex: 1, minWidth: 0 }}
                placeholder="Search, e.g. chicken, oats or a barcode"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setFound(null);
                  setMsg(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && q.trim().length >= 2) searchShops();
                }}
                autoFocus={!swapFrom}
              />
              <button className="btn scan-btn" onClick={() => setScanning(true)} disabled={busy} aria-label="Scan a barcode">
                {Icon.barcode}
                Scan
              </button>
            </div>
            {!q.trim() && recent.length && !swapFrom ? <span className="eyebrow">Recent</span> : null}
            <div className="picker-list">
              {(swapFrom && !q.trim() ? [] : results).map((f) => (
                <button key={f.id} className="pick" onClick={() => choose(f)}>
                  <span>
                    <b>{label(f)}</b>
                    <small>
                      {energyText(Number(f.kcal), kj)} per 100 g · P {Number(f.protein_g)} · C {Number(f.carbs_g)} · F {Number(f.fat_g)}
                      {f.owner_id ? " · your food" : ""}
                    </small>
                  </span>
                  <span className="chip pink">Pick</span>
                </button>
              ))}
              {catFoods.length ? <span className="eyebrow">{country === "NZ" ? "NZ supermarket and everyday foods" : "Supermarket and everyday foods"}</span> : null}
              {catFoods.map((f, i) => (
                <button key={`cat-${f.source}-${f.barcode ?? f.name}-${i}`} className="pick" onClick={() => choose(f)}>
                  <span>
                    <b>{label(f)}</b>
                    <small>
                      {energyText(Number(f.kcal), kj)} per 100 g · P {f.protein_g} · C {f.carbs_g} · F {f.fat_g}
                    </small>
                  </span>
                  <span className="chip pink">Pick</span>
                </button>
              ))}
              {found?.length ? <span className="eyebrow">From the supermarket database</span> : null}
              {found?.map((f, i) => (
                <button key={`off-${f.barcode ?? i}`} className="pick" onClick={() => choose(f)}>
                  <span>
                    <b>{label(f)}</b>
                    <small>
                      {energyText(Number(f.kcal), kj)} per 100 g · P {f.protein_g} · C {f.carbs_g} · F {f.fat_g}
                    </small>
                  </span>
                  <span className="chip pink">Pick</span>
                </button>
              ))}
              {q.trim() && !results.length && !catFoods.length && !found ? <p className="muted small">Not in the app yet. Search the supermarket database below.</p> : null}
            </div>
            {msg ? <p className="alert small">{msg}</p> : null}
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <button className="btn" onClick={searchShops} disabled={busy || q.trim().length < 2}>
                {busy ? "Searching…" : "Search supermarket foods"}
              </button>
              <button className="link" onClick={addOwn}>
                + Add your own from a label
              </button>
            </div>
            {catFoods.length || found?.length ? <FoodCredit foodfiles={catFoods.some((f) => f.source === "foodfiles")} /> : null}
          </>
        )}
      </aside>
      {scanning ? <BarcodeScanner onCode={scanned} onClose={() => setScanning(false)} onType={() => setScanning(false)} /> : null}
    </>,
    document.body,
  );
}

/** Credit lines the data licences ask for (Open Food Facts: ODbL; NZ FOODfiles: Plant & Food Research and the Ministry of Health). */
function FoodCredit({ foodfiles }: { foodfiles: boolean }) {
  return (
    <p className="muted small" style={{ margin: 0, fontSize: 11 }}>
      Supermarket food data from{" "}
      <a href="https://openfoodfacts.org" target="_blank" rel="noreferrer">
        Open Food Facts
      </a>{" "}
      (Open Database Licence).
      {foodfiles ? " Everyday NZ foods from NZ FOODfiles, © The New Zealand Institute for Plant & Food Research Limited and the Ministry of Health." : ""}
    </p>
  );
}

function OwnFood({
  initialName,
  barcode,
  onCancel,
  onSaved,
}: {
  initialName: string;
  barcode: string | null;
  onCancel: () => void;
  onSaved: (f: Food) => void;
}) {
  const [v, setV] = useState({
    name: initialName,
    brand: "",
    kcal: "",
    protein_g: "",
    carbs_g: "",
    fat_g: "",
    fibre_g: "",
    sodium_mg: "",
    salt: "",
    serving_g: "",
    unit_name: "",
  });
  const [kjIn, setKjIn] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((c) => ({ ...c, [k]: e.target.value }));

  function save() {
    const energy = num(v.kcal);
    if (!v.name.trim() || energy == null) return setMsg("Add a name and the energy per 100 g.");
    if (v.unit_name.trim() && !num(v.serving_g)) return setMsg("Add the grams in one, so we can count them.");
    // Labels give salt in the UK and sodium in NZ and Australia. Salt ÷ 2.5 = sodium.
    const sodium = num(v.sodium_mg) ?? (num(v.salt) != null ? Math.round((num(v.salt)! / 2.5) * 1000) : null);
    start(async () => {
      const r = await saveFood({
        name: v.name,
        brand: v.brand.trim() || null,
        kcal: kjIn ? Math.round((energy / 4.184) * 10) / 10 : energy,
        protein_g: num(v.protein_g) ?? 0,
        carbs_g: num(v.carbs_g) ?? 0,
        fat_g: num(v.fat_g) ?? 0,
        fibre_g: num(v.fibre_g),
        sodium_mg: sodium,
        serving_g: num(v.serving_g),
        serving_name: v.unit_name.trim() ? `1 ${v.unit_name.trim()}` : null,
        unit_name: v.unit_name.trim() || null,
        barcode,
        source: "client",
      });
      if (r.error || !r.food) return setMsg(r.error ?? "Couldn't save.");
      onSaved(r.food);
    });
  }

  return (
    <>
      {barcode ? (
        <p className="alert small" style={{ margin: 0 }}>
          We couldn&apos;t find barcode {barcode}. Add it from the label once and it&apos;ll scan straight in next time.
        </p>
      ) : null}
      <p className="muted small" style={{ margin: 0 }}>
        Copy the <b>per 100 g</b> column from the label.
      </p>
      <label className="field">
        <span>Name</span>
        <input className="ctl" value={v.name} onChange={set("name")} />
      </label>
      <label className="field">
        <span>
          Brand <span className="hint">(optional)</span>
        </span>
        <input className="ctl" value={v.brand} onChange={set("brand")} />
      </label>
      <div className="bx-grid">
        <label>
          Energy
          <input className="ctl num" inputMode="decimal" value={v.kcal} onChange={set("kcal")} />
        </label>
        <label>
          Unit
          <select className="ctl" value={kjIn ? "kj" : "kcal"} onChange={(e) => setKjIn(e.target.value === "kj")}>
            <option value="kcal">kcal</option>
            <option value="kj">kJ</option>
          </select>
        </label>
        <label>
          Protein (g)
          <input className="ctl num" inputMode="decimal" value={v.protein_g} onChange={set("protein_g")} />
        </label>
        <label>
          Carbs (g)
          <input className="ctl num" inputMode="decimal" value={v.carbs_g} onChange={set("carbs_g")} />
        </label>
        <label>
          Fat (g)
          <input className="ctl num" inputMode="decimal" value={v.fat_g} onChange={set("fat_g")} />
        </label>
        <label>
          Fibre (g)
          <input className="ctl num" inputMode="decimal" value={v.fibre_g} onChange={set("fibre_g")} />
        </label>
        <label>
          Sodium (mg)
          <input className="ctl num" inputMode="decimal" value={v.sodium_mg} onChange={set("sodium_mg")} />
        </label>
        <label>
          or Salt (g)
          <input className="ctl num" inputMode="decimal" value={v.salt} onChange={set("salt")} />
        </label>
        <label>
          Serving (g)
          <input className="ctl num" inputMode="decimal" value={v.serving_g} onChange={set("serving_g")} />
        </label>
        <label>
          Counted as <span className="hint">(optional)</span>
          <input className="ctl" maxLength={30} placeholder="e.g. slice, egg" value={v.unit_name} onChange={set("unit_name")} />
        </label>
      </div>
      {msg ? <p className="alert error small">{msg}</p> : null}
      <div className="row" style={{ gap: 8 }}>
        <button className="btn" onClick={onCancel}>
          Back
        </button>
        <button className="btn primary" onClick={save} disabled={busy}>
          {busy ? "Saving…" : "Save food"}
        </button>
      </div>
    </>
  );
}
