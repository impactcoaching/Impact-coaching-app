"use client";

import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "min" | "max"> & {
  value: number | null | undefined;
  /** Called while typing with the number, or null when the box is empty. */
  onValue: (n: number | null) => void;
  /** Put back when the box is left empty (on blur). Leave out to allow empty. */
  fallback?: number;
  min?: number;
  max?: number;
  /** Allow a decimal point (kg, litres, grams). Whole numbers otherwise. */
  decimal?: boolean;
};

const parse = (t: string, decimal: boolean): number | null => {
  const s = t.trim().replace(",", ".");
  if (s === "" || s === ".") return null;
  const n = decimal ? Number(s) : parseInt(s, 10);
  return Number.isFinite(n) ? n : null;
};

const show = (v: number | null | undefined) => (v == null || Number.isNaN(v) ? "" : String(v));

/**
 * A number box that keeps what's typed as text, so it can be backspaced to
 * empty (or typed as "1." on the way to "1.5") without snapping back to 0.
 * The tidy-up (fallback, min, max) happens when the box loses focus.
 */
export function NumField({ value, onValue, fallback, min, max, decimal = false, onBlur, inputMode, ...rest }: Props) {
  const [text, setText] = useState(show(value));
  const sent = useRef<number | null | undefined>(value);

  // Follow outside changes (a template loaded, a value reset) but not our own.
  useEffect(() => {
    if (value !== sent.current) {
      sent.current = value;
      setText(show(value));
    }
  }, [value]);

  const emit = (n: number | null) => {
    sent.current = n;
    onValue(n);
  };

  return (
    <input
      {...rest}
      type="text"
      inputMode={inputMode ?? (decimal ? "decimal" : "numeric")}
      value={text}
      onChange={(e) => {
        const raw = e.target.value;
        const clean = decimal ? raw.replace(/[^\d.,]/g, "") : raw.replace(/\D/g, "");
        setText(clean);
        const n = parse(clean, decimal);
        if (n != null || fallback === undefined) emit(n);
      }}
      onBlur={(e) => {
        let n = parse(text, decimal);
        if (n == null) n = fallback ?? null;
        if (n != null && min != null) n = Math.max(min, n);
        if (n != null && max != null) n = Math.min(max, n);
        setText(show(n));
        if (n !== sent.current) emit(n);
        onBlur?.(e);
      }}
    />
  );
}
