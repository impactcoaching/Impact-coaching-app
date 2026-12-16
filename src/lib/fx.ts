// Rough overseas price guides ("about NZ$360, A$300 or US$190"), kept up to date from the daily
// European Central Bank rates (Frankfurter: free, no key). Fetched at most once a day per currency;
// if the rate service is down, the fallback rates below are used instead. Everyone still pays in
// the listed currency: these are only a guide.

type Cur = "GBP" | "NZD" | "AUD" | "USD";
const SYMBOL: Record<Cur, string> = { GBP: "£", NZD: "NZ$", AUD: "A$", USD: "US$" };

/** 1 GBP in each currency, as of 15 Dec 2026. Only used when the live rates can't be fetched. */
const FALLBACK_PER_GBP: Record<Cur, number> = { GBP: 1, NZD: 2.3964, AUD: 1.9909, USD: 1.2825 };

const DAY_SECONDS = 86_400;

/** How much 1 of `base` is in each other currency. */
export async function ratesFrom(base: Cur): Promise<Record<Cur, number>> {
  const fallback = Object.fromEntries(
    (Object.keys(FALLBACK_PER_GBP) as Cur[]).map((c) => [c, FALLBACK_PER_GBP[c] / FALLBACK_PER_GBP[base]]),
  ) as Record<Cur, number>;
  try {
    const res = await fetch(`https://api.frankfurter.dev/v1/latest?base=${base}&symbols=GBP,NZD,AUD,USD`, {
      next: { revalidate: DAY_SECONDS },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return fallback;
    const data = (await res.json()) as { rates?: Partial<Record<Cur, number>> };
    const out = { ...fallback, [base]: 1 };
    for (const c of Object.keys(fallback) as Cur[]) {
      const r = data.rates?.[c];
      if (typeof r === "number" && r > 0) out[c] = r;
    }
    return out;
  } catch {
    return fallback;
  }
}

/** Rounded to the nearest 5, so it reads as a guide rather than an exact figure. */
const round5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);

/** "about NZ$360, A$300 or US$190" for an amount in `base`, listing `to` in order. */
export function approxText(amount: number, rates: Record<Cur, number>, to: Cur[]) {
  const parts = to.map((c) => `${SYMBOL[c]}${round5(amount * rates[c]).toLocaleString("en-GB")}`);
  return `about ${parts.slice(0, -1).join(", ")} or ${parts[parts.length - 1]}`;
}
