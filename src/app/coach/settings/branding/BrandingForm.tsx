"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { saveBranding } from "@/app/actions/branding";
import { SaveButton } from "@/components/SaveButton";
import { createClient } from "@/lib/supabase/client";
import { CURRENCIES, mix, type Brand, type BrandRow } from "@/lib/brand";

const CURRENCY_NAMES: Record<(typeof CURRENCIES)[number], string> = {
  gbp: "£ Pounds",
  nzd: "NZ$ New Zealand dollars",
  aud: "A$ Australian dollars",
  usd: "US$ US dollars",
  eur: "€ Euros",
  cad: "C$ Canadian dollars",
};

// The app icon sizes phones and browsers ask for (manifest.ts and layout.tsx read them from the folder).
const ICONS = [
  { name: "icon-512.png", size: 512, pad: 0.1 },
  { name: "maskable-512.png", size: 512, pad: 0.22 }, // Android crops these to a circle, so keep the logo well inside
  { name: "icon-192.png", size: 192, pad: 0.1 },
  { name: "apple-icon.png", size: 180, pad: 0.1 },
  { name: "favicon-64.png", size: 64, pad: 0.04 },
] as const;
const BACKS = { dark: "#060607", white: "#ffffff", accent: "accent" } as const;
type Back = keyof typeof BACKS;

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("That file isn't an image we can read. Try a PNG or JPEG."));
    img.src = url;
  });
}

function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't make the icon."))), "image/png"));
}

/** A square icon: the picture fitted inside, on a solid background (iPhones show transparent corners as black). */
function drawIcon(img: HTMLImageElement, size: number, pad: number, back: string) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  g.fillStyle = back;
  g.fillRect(0, 0, size, size);
  const room = size * (1 - pad * 2);
  const k = Math.min(room / img.naturalWidth, room / img.naturalHeight);
  const w = img.naturalWidth * k, h = img.naturalHeight * k;
  g.imageSmoothingQuality = "high";
  g.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
  return c;
}

/** The logo for the sign-in and welcome screens: at most 800 wide, transparency kept. */
function drawLogo(img: HTMLImageElement) {
  const k = Math.min(1, 800 / img.naturalWidth, 300 / img.naturalHeight);
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * k);
  c.height = Math.round(img.naturalHeight * k);
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

export function BrandingForm({ row, defaults: d, disabled }: { row: BrandRow | null; defaults: Brand; disabled: boolean }) {
  const [state, action] = useActionState(saveBranding, null);
  const form = useRef<HTMLFormElement>(null);
  const [name, setName] = useState(row?.brand_name ?? "");
  const [short, setShort] = useState(row?.brand_short ?? "");
  const [mark, setMark] = useState(row?.wordmark ?? "");
  const [accent, setAccent] = useState(row?.accent ?? "");
  const [first, setFirst] = useState(row?.coach_first_name ?? "");
  const [logo, setLogo] = useState(row?.logo_url ?? "");
  const [iconDir, setIconDir] = useState(row?.icon_dir ?? "");
  const [back, setBack] = useState<Back>("dark");
  const [busy, setBusy] = useState<"" | "icon" | "logo">("");
  const [upErr, setUpErr] = useState("");
  const [iconFromLogo, setIconFromLogo] = useState(false);

  // Uploads change hidden boxes, which don't fire events: tell the Save button something changed.
  useEffect(() => {
    form.current?.dispatchEvent(new Event("input", { bubbles: true }));
  }, [logo, iconDir]);

  const shown = {
    name: name.trim() || d.BRAND_NAME,
    short: short.trim() || (name.trim() ? name.trim().split(" ")[0] : d.BRAND_SHORT),
    mark: (mark.trim() || short.trim() || (name.trim() ? name.trim().split(" ")[0] : d.WORDMARK)).toUpperCase(),
    accent: /^#[0-9a-f]{6}$/i.test(accent) ? accent.toLowerCase() : d.ACCENT,
    first: first.trim() || d.COACH_NAME,
    icon: iconDir || d.ICON_DIR,
    logo: logo || d.LOGO,
  };
  const rgb = [1, 3, 5].map((i) => parseInt(shown.accent.slice(i, i + 2), 16)).join(", ");
  const hi = accent ? mix(shown.accent, "#ffffff", 0.22) : d.ACCENT_HI;
  const vars = {
    "--pink": shown.accent,
    "--pink-hi": hi,
    "--pink-rgb": rgb,
    "--pink-soft": `rgba(${rgb}, 0.15)`,
    "--pink-glow": `rgba(${rgb}, 0.45)`,
  } as React.CSSProperties;

  async function upload(kind: "icon" | "logo", file: File | undefined) {
    if (!file || !row) return;
    setUpErr("");
    setBusy(kind);
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("That picture is over 10 MB. Try a smaller one.");
      const img = await loadImage(file);
      if (img.naturalWidth < 64 || img.naturalHeight < 64) throw new Error("That picture is very small. Use one at least 512 pixels across.");
      const supabase = createClient();
      const folder = `${row.id}/${Date.now()}`;
      const put = async (name: string, c: HTMLCanvasElement) => {
        const { error } = await supabase.storage.from("brand").upload(`${folder}/${name}`, await toPng(c), { contentType: "image/png", cacheControl: "31536000", upsert: false });
        if (error) throw new Error("The upload didn't work. Please try again.");
      };
      const base = supabase.storage.from("brand").getPublicUrl(folder).data.publicUrl;
      if (kind === "icon") {
        const bg = back === "accent" ? shown.accent : BACKS[back];
        for (const i of ICONS) await put(i.name, drawIcon(img, i.size, i.pad, bg));
        setIconDir(base);
      } else {
        await put("logo.png", drawLogo(img));
        // No app icon yet: make one from the logo too, so the home screen matches. A separate icon can still be chosen.
        if (!iconDir) {
          const bg = back === "accent" ? shown.accent : BACKS[back];
          for (const i of ICONS) await put(i.name, drawIcon(img, i.size, i.pad, bg));
          setIconDir(base);
          setIconFromLogo(true);
        }
        setLogo(`${base}/logo.png`);
      }
    } catch (e) {
      setUpErr(e instanceof Error ? e.message : "The upload didn't work. Please try again.");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="brandset">
      <form ref={form} action={action} className="stack" style={{ gap: 12 }}>
        <fieldset disabled={disabled} className="stack" style={{ gap: 12, border: 0, padding: 0, margin: 0 }}>
          <h2 style={{ margin: "6px 0 0" }}>Your business</h2>
          <label className="field">
            Business name <span className="hint">on the sign-in page, emails and PDFs</span>
            <input className="ctl" name="brand_name" value={name} onChange={(e) => setName(e.target.value)} placeholder={d.BRAND_NAME} maxLength={60} />
          </label>
          <div className="grid2">
            <label className="field">
              Short name <span className="hint">under the app icon</span>
              <input className="ctl" name="brand_short" value={short} onChange={(e) => setShort(e.target.value)} placeholder={d.BRAND_SHORT} maxLength={20} />
            </label>
            <label className="field">
              Top corner word <span className="hint">shown in capitals</span>
              <input className="ctl" name="wordmark" value={mark} onChange={(e) => setMark(e.target.value)} placeholder={d.WORDMARK} maxLength={16} />
            </label>
          </div>
          <div className="grid2">
            <label className="field">
              Colour
              <span className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
                <input type="color" aria-label="Pick a colour" value={shown.accent} onChange={(e) => setAccent(e.target.value)} style={{ width: 48, height: 44, padding: 2, border: 0, background: "none" }} />
                <input className="ctl" name="accent" value={accent} onChange={(e) => setAccent(e.target.value)} placeholder={d.ACCENT} maxLength={7} />
              </span>
            </label>
            <label className="field">
              Prices in
              <select className="ctl" name="currency" defaultValue={row?.currency ?? ""}>
                <option value="">{CURRENCY_NAMES[d.CURRENCY]} (default)</option>
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {CURRENCY_NAMES[c]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <h2 style={{ margin: "10px 0 0" }}>You</h2>
          <div className="grid2">
            <label className="field">
              First name <span className="hint">&quot;Message Sam&quot;</span>
              <input className="ctl" name="coach_first_name" value={first} onChange={(e) => setFirst(e.target.value)} placeholder={d.COACH_NAME} maxLength={40} />
            </label>
            <label className="field">
              Full name <span className="hint">privacy policy</span>
              <input className="ctl" name="coach_full_name" defaultValue={row?.coach_full_name ?? ""} placeholder={d.COACH_FULL_NAME} maxLength={80} />
            </label>
            <label className="field">
              Clients read
              <select className="ctl" name="pronoun" defaultValue={row?.pronoun ?? ""}>
                <option value="">{d.HE === "she" ? "she / her" : "he / him"} (default)</option>
                <option value="he">he / him</option>
                <option value="she">she / her</option>
              </select>
            </label>
            <label className="field">
              Country you&apos;re based in
              <input className="ctl" name="country" defaultValue={row?.country ?? ""} placeholder={d.COACH_COUNTRY} maxLength={60} />
            </label>
          </div>
          <label className="field">
            Contact email <span className="hint">public: privacy page and email replies</span>
            <input className="ctl" type="email" name="contact_email" defaultValue={row?.contact_email ?? ""} placeholder={d.CONTACT_EMAIL} maxLength={120} />
          </label>

          <h2 style={{ margin: "10px 0 0" }}>Logo and app icon</h2>
          <input type="hidden" name="icon_dir" value={iconDir} />
          <input type="hidden" name="logo_url" value={logo} />
          <div className="card stack" style={{ gap: 10 }}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <span>
                <b>App icon</b>
                <br />
                <span className="muted small">A square picture works best, at least 512 pixels.</span>
              </span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`${shown.icon}/icon-192.png`} alt="" width={56} height={56} style={{ borderRadius: 13 }} />
            </div>
            <div className="seg" role="group" aria-label="Icon background">
              {(Object.keys(BACKS) as Back[]).map((b) => (
                <button type="button" key={b} className={back === b ? "on" : ""} onClick={() => setBack(b)}>
                  {b === "dark" ? "Dark" : b === "white" ? "White" : "Your colour"}
                </button>
              ))}
            </div>
            <div className="row">
              <label className="btn small">
                {busy === "icon" ? "Making your icons…" : "Choose picture"}
                <input type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={!!busy} onChange={(e) => upload("icon", e.target.files?.[0])} />
              </label>
              {iconDir ? (
                <button type="button" className="btn small" onClick={() => setIconDir("")}>
                  Use the default
                </button>
              ) : null}
            </div>
          </div>
          <div className="card stack" style={{ gap: 10 }}>
            <div>
              <b>Logo</b> <span className="muted small">optional, top left of every screen and on the sign-in screen</span>
            </div>
            {shown.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={shown.logo} alt="" style={{ maxWidth: 220, maxHeight: 80, objectFit: "contain", alignSelf: "flex-start" }} />
            ) : null}
            <div className="row">
              <label className="btn small">
                {busy === "logo" ? "Uploading…" : "Choose logo"}
                <input type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={!!busy} onChange={(e) => upload("logo", e.target.files?.[0])} />
              </label>
              {logo ? (
                <button type="button" className="btn small" onClick={() => setLogo("")}>
                  Remove
                </button>
              ) : null}
            </div>
          </div>
          {iconFromLogo ? <p className="muted small">Your app icon has been made from your logo too. Choose a different picture under App icon if you&apos;d rather.</p> : null}
          {upErr ? <p className="alert error">{upErr}</p> : null}
          {state?.error ? <p className="alert error">{state.error}</p> : null}
          {state?.ok ? <p className="alert ok">{state.ok}</p> : null}
          <SaveButton label="Save branding" />
        </fieldset>
      </form>

      <aside className="brandset-preview" aria-label="Preview" style={vars}>
        <span className="seg-lbl">Preview</span>
        <div className="brandset-phone">
          {shown.logo ? (
            <span className="brand brand-logo">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={shown.logo} alt="" />
            </span>
          ) : (
            <span className="brand">
              {shown.mark}
              <b>.</b>
            </span>
          )}
          <span className="eyebrow" style={{ marginTop: 18 }}>Hi Sophie</span>
          <h1 style={{ fontSize: 34 }}>
            Today<span>leg day</span>
          </h1>
          <div className="card stack" style={{ gap: 8 }}>
            <b>Check-in due Sunday</b>
            <span className="muted small">{shown.first} replies by video once it&apos;s in.</span>
            <span className="btn primary block">Message {shown.first}</span>
          </div>
        </div>
        <div className="brandset-home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${shown.icon}/icon-192.png`} alt="" width={60} height={60} />
          <small>{shown.short}</small>
        </div>
        <span className="muted small">{shown.name}</span>
      </aside>
    </div>
  );
}
