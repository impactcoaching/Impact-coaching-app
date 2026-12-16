import Link from "next/link";
import { splitTourLinks } from "@/lib/tours";

/** A message's words, with any tour link shown as a button. Coaches see what their client will tap. */
export function MessageText({ body, client }: { body: string; client: boolean }) {
  const parts = splitTourLinks(body);
  if (parts.length === 1 && "text" in parts[0]) return <p>{body}</p>;
  return (
    <p>
      {parts.map((p, i) =>
        "text" in p ? (
          <span key={i}>{p.text}</span>
        ) : client ? (
          <Link key={i} href={`${p.tour.path}?tour=${p.tour.id}`} className="tour-link">
            ▶ View the tour: {p.tour.label}
          </Link>
        ) : (
          <span key={i} className="tour-link" title="Your client taps this to open the tour">
            ▶ Tour: {p.tour.label}
          </span>
        ),
      )}
    </p>
  );
}
