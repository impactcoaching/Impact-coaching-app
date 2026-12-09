"use client";

// Gives client components the coach brand the server worked out for this page (lib/brand-server.ts).
import { createContext, useContext } from "react";
import { DEFAULT_BRAND, type Brand } from "@/lib/brand";

const BrandContext = createContext<Brand>(DEFAULT_BRAND);

export function BrandProvider({ brand, children }: { brand: Brand; children: React.ReactNode }) {
  return <BrandContext.Provider value={brand}>{children}</BrandContext.Provider>;
}

/** This coach's brand: `const { COACH_NAME, HE } = useBrand()`. */
export function useBrand() {
  return useContext(BrandContext);
}
