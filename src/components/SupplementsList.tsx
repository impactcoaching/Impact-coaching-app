import { HOW_OFTEN, type Supplement } from "@/lib/supplements";
import { getBrand } from "@/lib/brand-server";

/** The client's supplements from Adam, on the Food page. Shows nothing if there are none. */
export async function SupplementsList({ items }: { items: Supplement[] }) {
  const { COACH_NAME } = await getBrand();
  if (!items.length) return null;
  return (
    <section className="card" id="supplements" style={{ gap: 10 }}>
      <div>
        <span className="eyebrow">From {COACH_NAME}</span>
        <h2 style={{ margin: "2px 0 0" }}>Your supplements</h2>
      </div>
      <div>
        {items.map((s) => (
          <div key={s.id} className="habit-row" style={{ alignItems: "flex-start" }}>
            <div style={{ minWidth: 0 }}>
              <b>{s.name}</b>
              {s.timing ? (
                <span className="small muted" style={{ display: "block" }}>
                  {s.timing}
                </span>
              ) : null}
              {s.notes ? (
                <span className="small muted" style={{ display: "block", fontStyle: "italic" }}>
                  {s.notes}
                </span>
              ) : null}
            </div>
            <div style={{ textAlign: "right", flex: "none" }}>
              {s.amount ? <b className="small" style={{ display: "block", color: "var(--pink-hi)" }}>{s.amount}</b> : null}
              <span className="small muted">{HOW_OFTEN[s.often]}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
