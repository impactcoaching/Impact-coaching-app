// The founding coach offer on /coaches (Adam, 9 Dec 2026 NZ). Change the price here and the page follows.

export const COACH_OFFER = {
  spots: 5,
  monthlyNzd: 109,
  /** Paid 12 months upfront (2 months free). Needs STRIPE_PRICE_COACH_ANNUAL in Stripe at the same amount. */
  yearlyNzd: 1090,
  /** Rough conversions for coaches overseas. Stripe charges NZ$ and their bank converts it. */
  approx: "about £49, A$96 or US$63",
  freeMonths: 1,
  clientsSetUp: 3,
};

export const CLIENT_BANDS = ["Under 10", "10 to 25", "26 to 50", "Over 50"] as const;
