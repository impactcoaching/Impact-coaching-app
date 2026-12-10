import { answerText, type SendRow } from "@/lib/forms";

/** A sent form's answers, for the coach. Scale answers show last time's score from the same form. */
export function SendAnswers({ send, photos, prev }: { send: Pick<SendRow, "questions" | "answers">; photos: Record<string, string>; prev?: Pick<SendRow, "questions" | "answers"> | null }) {
  return (
    <div className="fanswers">
      {send.questions.map((q, i) => {
        const v = send.answers?.[q.id];
        const before = prev && q.type === "scale" ? prev.answers?.[prev.questions.find((p) => p.label === q.label && p.type === "scale")?.id ?? ""] : undefined;
        return (
          <div key={q.id} className="fanswer">
            <span className="muted small">
              {i + 1}. {q.label}
            </span>
            {q.type === "photo" && Array.isArray(v) ? (
              <div className="row" style={{ gap: 8 }}>
                {(v as string[]).map((p) =>
                  photos[p] ? (
                    <a key={p} href={photos[p]} target="_blank" rel="noreferrer" className="fphoto">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={photos[p]} alt={q.label} />
                    </a>
                  ) : null,
                )}
              </div>
            ) : q.type === "scale" && typeof v === "number" ? (
              <div className="fscale">
                <b>{v}</b>
                <div className="fscale-bar">
                  <div style={{ width: `${v * 10}%` }} />
                </div>
                {typeof before === "number" ? <span className="muted small">last time {before}</span> : null}
              </div>
            ) : (
              <span style={{ whiteSpace: "pre-wrap" }}>{answerText(q, v)}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
