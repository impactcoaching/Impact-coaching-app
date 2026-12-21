"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { FoodPicker } from "@/components/FoodPicker";
import { NumField } from "@/components/NumField";
import { saveOwnRecipe, saveRecipe } from "@/app/actions/recipes";
import { uploadFile } from "@/lib/upload";
import { cookedText, energyText, gramsNote, showsKj, type Food } from "@/lib/nutrition";
import { AmountField } from "@/components/AmountField";
import { SHARES, type VaultShare } from "@/lib/vault";
import { RECIPE_BUCKET, RECIPE_PHOTO_ACCEPT, RECIPE_PHOTO_MAX_MB, RECIPE_TAGS, recipePhotoUrl, recipeTotals, type Recipe, type RecipeItem } from "@/lib/recipes";

type Client = { id: string; name: string; status: string };

/**
 * Everything about one recipe. Macros update as the grams change.
 * own: a client's own recipe (0093), so no photo, no line underneath and no sharing.
 */
export function RecipeEditor({
  recipe,
  foods: initialFoods,
  clients = [],
  chosen = [],
  country,
  own = false,
  recent,
}: {
  recipe: Recipe;
  foods: Food[];
  clients?: Client[];
  chosen?: string[];
  country: string | null;
  own?: boolean;
  recent?: Food[];
}) {
  const router = useRouter();
  const kj = showsKj(country);
  const [foods, setFoods] = useState(initialFoods);
  const [title, setTitle] = useState(recipe.title);
  const [blurb, setBlurb] = useState(recipe.blurb ?? "");
  const [serves, setServes] = useState<number | null>(recipe.serves);
  const [minutes, setMinutes] = useState<number | null>(recipe.minutes);
  const [tags, setTags] = useState<string[]>(recipe.tags);
  const [method, setMethod] = useState(recipe.method ?? "");
  const [share, setShare] = useState<VaultShare>(recipe.share);
  const [picked, setPicked] = useState<string[]>(chosen);
  const [items, setItems] = useState<RecipeItem[]>(recipe.items);
  const [photo, setPhoto] = useState<string | null>(recipe.photo_path);
  const [picker, setPicker] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [saving, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const byId = useMemo(() => new Map(foods.map((f) => [f.id, f])), [foods]);
  const s = serves && serves > 0 ? serves : 1;
  const whole = recipeTotals({ items, serves: 1 }, 1, byId);
  const one = recipeTotals({ items, serves: s }, 1, byId);

  function touch<T>(set: (v: T) => void) {
    return (v: T) => {
      set(v);
      setDirty(true);
      setMsg(null);
    };
  }

  async function upload(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    const up = await uploadFile(RECIPE_BUCKET, recipe.id, file, RECIPE_PHOTO_MAX_MB);
    setUploading(false);
    if (fileRef.current) fileRef.current.value = "";
    if (!up.path) return setMsg({ error: up.error });
    touch(setPhoto)(up.path);
  }

  function save() {
    start(async () => {
      const r = own
        ? await saveOwnRecipe({
            id: recipe.id,
            title,
            serves: s,
            minutes,
            tags: tags as (typeof RECIPE_TAGS)[number][],
            method: method.trim() || null,
            items: items.filter((i) => i.grams > 0),
          })
        : await saveRecipe({
        id: recipe.id,
        title,
        blurb: blurb.trim() || null,
        serves: s,
        minutes,
        tags: tags as (typeof RECIPE_TAGS)[number][],
        method: method.trim() || null,
        share,
        clients: picked,
        photo_path: photo,
        items: items.filter((i) => i.grams > 0),
      });
      if (r.error) setMsg({ error: r.error });
      else {
        setMsg({ ok: "Saved." });
        setDirty(false);
        router.refresh();
      }
    });
  }

  const photoUrl = recipePhotoUrl(photo);
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="card stack" style={{ gap: 12 }}>
        {!own ? (
        <div className="recipe-photo-edit">
          {photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photoUrl} alt="" />
          ) : (
            <span className="muted small">No photo yet</span>
          )}
          <div className="row" style={{ gap: 8 }}>
            <label className={`btn${uploading ? " disabled" : ""}`} style={{ cursor: uploading ? "progress" : "pointer" }}>
              {uploading ? "Uploading…" : photoUrl ? "Change photo" : "Add a photo"}
              <input ref={fileRef} type="file" accept={RECIPE_PHOTO_ACCEPT} disabled={uploading} onChange={(e) => upload(e.target.files?.[0])} style={{ display: "none" }} />
            </label>
            {photo ? (
              <button className="link small" onClick={() => touch(setPhoto)(null)}>
                Remove
              </button>
            ) : null}
          </div>
        </div>
        ) : null}
        <label className="field">
          Name
          <input className="ctl" value={title} maxLength={100} onChange={(e) => touch(setTitle)(e.target.value)} />
        </label>
        {!own ? (
          <label className="field">
            Line underneath (optional)
            <input className="ctl" value={blurb} maxLength={300} placeholder="e.g. Batch cook on Sunday, freezes well" onChange={(e) => touch(setBlurb)(e.target.value)} />
          </label>
        ) : null}
        <div className="grid2">
          <label className="field">
            Makes (servings)
            <NumField className="ctl num" decimal min={0.5} max={24} value={serves} onValue={touch(setServes)} aria-label="Servings" />
          </label>
          <label className="field">
            Time (minutes)
            <NumField className="ctl num" min={0} max={1440} value={minutes} onValue={touch(setMinutes)} aria-label="Minutes" />
          </label>
        </div>
        <div className="row" style={{ gap: 6 }} role="group" aria-label="Tags">
          {RECIPE_TAGS.map((t) => (
            <button key={t} type="button" className={`mini${tags.includes(t) ? " pink" : ""}`} aria-pressed={tags.includes(t)} onClick={() => touch(setTags)(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t])}>
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="card stack" style={{ gap: 8 }}>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
          <h2>Per serving</h2>
          <span className="muted small num">Whole recipe {energyText(whole.kcal, false)}</span>
        </div>
        <div className="recipe-macros num">
          <div>
            <b>{Math.round(one.kcal)}</b>
            <span>kcal{kj ? ` · ${Math.round(one.kcal * 4.184)} kJ` : ""}</span>
          </div>
          <div>
            <b>{Math.round(one.protein_g)}g</b>
            <span>protein</span>
          </div>
          <div>
            <b>{Math.round(one.carbs_g)}g</b>
            <span>carbs</span>
          </div>
          <div>
            <b>{Math.round(one.fat_g)}g</b>
            <span>fat</span>
          </div>
        </div>
        <span className="muted small num">Fibre {one.fibre_g} g per serving</span>
      </div>

      <div className="card stack" style={{ gap: 8 }}>
        <h2>Ingredients</h2>
        <span className="muted small">
          {own
            ? "Add everything that goes in, for the whole recipe. Weigh meat, rice and pasta raw if you can, it's more accurate."
            : "Raw weights for the whole recipe. Clients see them scaled to their servings, with a rough cooked weight."}
        </span>
        {items.map((it, i) => {
          const f = byId.get(it.food_id);
          return (
            <div key={`${it.food_id}-${i}`} className="frow recipe-ing-edit">
              <span>
                <b>{f?.name ?? "Food"}</b>
                {f?.brand ? <span className="muted small"> · {f.brand}</span> : null}
                {gramsNote(f, it.grams) || cookedText(f, it.grams) ? <span className="cooked">{[gramsNote(f, it.grams), cookedText(f, it.grams)].filter(Boolean).join(" · ")}</span> : null}
              </span>
              <AmountField food={f} grams={it.grams} onGrams={(g) => touch(setItems)(items.map((x, k) => (k === i ? { ...x, grams: g } : x)))} />
              <button className="iconbtn" aria-label="Remove food" onClick={() => touch(setItems)(items.filter((_, k) => k !== i))}>
                ✕
              </button>
            </div>
          );
        })}
        {items.length < 40 ? (
          <button className="link small" style={{ alignSelf: "flex-start" }} onClick={() => setPicker(true)}>
            + Add food
          </button>
        ) : null}
      </div>

      <div className="card stack" style={{ gap: 8 }}>
        <h2>Method</h2>
        <label className="field">
          {own ? "One step per line (optional)" : "One step per line"}
          <textarea className="ctl" rows={7} maxLength={6000} value={method} placeholder={"Cook the rice.\nFry the chicken and peppers.\nServe with a spoon of yoghurt."} onChange={(e) => touch(setMethod)(e.target.value)} />
        </label>
      </div>

      {!own ? (
      <div className="card stack" style={{ gap: 8 }}>
        <span className="small" style={{ fontWeight: 700 }}>
          Who sees it in their Vault
        </span>
        <div className="choices tight">
          {SHARES.map((x) => (
            <label key={x.value} className="choice">
              <input type="radio" name="share" value={x.value} checked={share === x.value} onChange={() => touch(setShare)(x.value)} />
              {x.label}
            </label>
          ))}
        </div>
        {share === "chosen" ? (
          <div className="vault-pick">
            {clients.length ? (
              clients.map((c) => (
                <label key={c.id} className="row" style={{ gap: 8 }}>
                  <input
                    type="checkbox"
                    checked={picked.includes(c.id)}
                    onChange={(e) => touch(setPicked)(e.target.checked ? [...picked, c.id] : picked.filter((x) => x !== c.id))}
                    style={{ width: "auto" }}
                  />
                  <span>
                    {c.name} <span className="muted small">{c.status}</span>
                  </span>
                </label>
              ))
            ) : (
              <span className="muted small">No clients yet.</span>
            )}
          </div>
        ) : null}
        <span className="muted small">Clients with this recipe in their plan can always open it.</span>
      </div>
      ) : null}

      {msg?.error ? <p className="alert error small" style={{ margin: 0 }}>{msg.error}</p> : null}
      {msg?.ok && !dirty ? (
        <p className="alert ok small" style={{ margin: 0 }}>
          {msg.ok}
          {own ? (
            <>
              {" "}
              <Link href={`/app/food/recipes/${recipe.id}`}>See it and log it ›</Link>
            </>
          ) : null}
        </p>
      ) : null}
      <div className="savebar">
        <button className="btn primary" onClick={save} disabled={saving || uploading || !dirty || !title.trim()}>
          {saving ? "Saving…" : dirty ? "Save recipe" : "Saved"}
        </button>
      </div>

      {picker ? (
        <FoodPicker
          title="Add an ingredient"
          foods={foods}
          recent={recent}
          country={country}
          kj={kj}
          onSaved={(f) => setFoods((cur) => (cur.some((x) => x.id === f.id) ? cur : [...cur, f]))}
          onClose={() => setPicker(false)}
          onPick={(f, g) => {
            setFoods((cur) => (cur.some((x) => x.id === f.id) ? cur : [...cur, f]));
            touch(setItems)([...items, { food_id: f.id, grams: g }]);
            setPicker(false);
          }}
        />
      ) : null}
    </div>
  );
}
