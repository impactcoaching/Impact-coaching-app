"use client";

import { useState } from "react";

const MIXES = [
  { food: "Chicken", name: "Smoky", mix: "Smoked paprika, garlic powder, cumin, a pinch of chilli and a squeeze of lime." },
  { food: "Beef mince", name: "Chilli", mix: "Cumin, smoked paprika, chilli powder, oregano, garlic and tinned tomatoes (log the tomatoes)." },
  { food: "White fish", name: "Lemon and herb", mix: "Lemon juice, dill or parsley, garlic and black pepper." },
  { food: "Prawns or turkey", name: "Stir fry", mix: "Ginger, garlic, chilli, lime and a splash of soy sauce." },
  { food: "Potatoes", name: "Roasties", mix: "Rosemary, garlic powder, paprika and black pepper. Weigh the oil, or use a spray." },
  { food: "Veg", name: "Curried", mix: "Curry powder, turmeric and cumin. Roast it hot so the edges go crisp." },
  { food: "Oats or yoghurt", name: "Sweet", mix: "Cinnamon, vanilla extract, or a teaspoon of cocoa powder." },
];

export function FlavourMixes() {
  const [pick, setPick] = useState(0);
  const m = MIXES[pick];
  return (
    <div className="card">
      <h2>Easy flavour mixes</h2>
      <p className="muted small">What are you cooking?</p>
      <div className="guide-opts wrap">
        {MIXES.map((x, i) => (
          <button key={x.food} type="button" aria-pressed={pick === i} onClick={() => setPick(i)}>
            {x.food}
          </button>
        ))}
      </div>
      <div className="guide-ans" aria-live="polite">
        <b>{m.name}</b>
        <p>{m.mix}</p>
      </div>
    </div>
  );
}
