"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveHomePrefs } from "@/app/actions/home";
import { HOME_CARDS, cardOn, type HomeCardId, type HomeChoices } from "@/lib/home";
import { Sheet } from "./Sheet";
import { withCoach } from "@/lib/brand";
import { useBrand } from "@/components/BrandProvider";

/** "Edit home": one switch per card. The weigh-in can't be switched off here. */
export function EditHome({ choices: initial, variant, readOnly, selfGuided, hidden = [] }: { choices: HomeChoices; variant: "pill" | "wide"; readOnly: boolean; selfGuided?: boolean; hidden?: HomeCardId[] }) {
  const { COACH_NAME } = useBrand();
  const [open, setOpen] = useState(false);
  const [choices, setChoices] = useState<HomeChoices>(initial);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  if (readOnly) return null;

  const flip = (id: HomeCardId) => {
    const next = { ...choices, [id]: !cardOn(choices, id) };
    setChoices(next);
    setErr("");
    start(async () => {
      const r = await saveHomePrefs({ cards: next });
      if (r.error) setErr(r.error);
      else router.refresh();
    });
  };

  return (
    <>
      <button type="button" className={variant === "pill" ? "home-pen" : "home-editbtn"} onClick={() => setOpen(true)}>
        {variant === "pill" ? "Edit home" : "Choose what's on my home"}
      </button>
      {open ? (
        <Sheet title="Your home" onClose={() => setOpen(false)}>
          <p className="muted small" style={{ margin: 0 }}>
            Switch on what you want to see. You can change it any time.
          </p>
          <div>
            {HOME_CARDS.filter((c) => (selfGuided || !("selfGuided" in c)) && !hidden.includes(c.id)).map((c) => {
              const fixed = "fixed" in c && c.fixed;
              const on = cardOn(choices, c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-disabled={fixed || undefined}
                  className="home-sw"
                  onClick={() => !fixed && flip(c.id)}
                >
                  <span className="lab">
                    {c.name}
                    <small>{withCoach(c.hint, COACH_NAME)}</small>
                  </span>
                  <span className="knob" aria-hidden="true" />
                </button>
              );
            })}
          </div>
          {err ? (
            <p className="alert error small" role="alert" style={{ margin: 0 }}>
              {err}
            </p>
          ) : null}
          <button type="button" className="btn primary block" onClick={() => setOpen(false)} disabled={pending}>
            Done
          </button>
        </Sheet>
      ) : null}
    </>
  );
}
