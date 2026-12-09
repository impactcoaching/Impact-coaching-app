"use client";

import { useFormStatus } from "react-dom";

export function EnquiryButton() {
  const { pending } = useFormStatus();
  return (
    <button className="btn primary block" disabled={pending}>
      {pending ? "Sending..." : "Send"}
    </button>
  );
}
