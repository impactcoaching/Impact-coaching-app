import Link from "next/link";
import { getBrand } from "@/lib/brand-server";

/** Bottom of the help pages: the contact form for self-guided and trial, Messages for coached clients. */
export async function StillStuck({ form }: { form: boolean }) {
  const { COACH_NAME } = await getBrand();
  return (
    <div className="card stack" style={{ gap: 8 }}>
      <b>Still stuck?</b>
      <p className="muted small" style={{ margin: 0 }}>
        {form ? "Send me a message and I'll reply within 2 working days, usually sooner." : "Just ask me in Messages, same as always."}
      </p>
      <Link href={form ? "/app/help/contact" : "/app/messages"} className="btn primary block">
        {form ? "Contact support" : `Message ${COACH_NAME}`}
      </Link>
    </div>
  );
}
