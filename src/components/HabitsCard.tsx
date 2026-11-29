/** The client's daily habits from Adam, on their Home page. Shows nothing when there are none. */
export function HabitsCard({ habits }: { habits: string[] | null | undefined }) {
  if (!habits?.length) return null;
  return (
    <section className="card" style={{ gap: 10 }}>
      <div>
        <span className="eyebrow">From Adam</span>
        <h2>Your daily habits</h2>
      </div>
      <ul className="habits">
        {habits.map((h, i) => (
          <li key={i}>{h}</li>
        ))}
      </ul>
    </section>
  );
}
