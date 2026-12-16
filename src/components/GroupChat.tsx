"use client";

import { MessageText } from "@/components/MessageText";
import { TourLinkButton } from "@/components/TourLinkButton";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { deleteGroupMessage, flagGroupMessage, markGroupRead, sendGroupMessage } from "@/app/actions/groups";
import { uploadFile } from "@/lib/upload";
import type { GroupPerson, GroupPost } from "@/lib/groups-server";

/**
 * One group conversation. Names show above other people's posts. New posts show up every
 * 15 seconds while it's open. No alerts anywhere: unread counts only.
 * coach: the coach can delete any post; a client can flag other people's posts.
 */
export function GroupChat({
  groupId,
  meId,
  coach,
  coachName,
  people,
  posts,
  canPost,
  readOnly,
  timeZone,
}: {
  groupId: string;
  meId: string;
  coach: boolean;
  coachName: string;
  people: GroupPerson[];
  posts: GroupPost[];
  canPost: boolean;
  readOnly?: boolean;
  timeZone?: string;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [ask, setAsk] = useState<{ id: string; kind: "delete" | "flag" } | null>(null);
  const [busy, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const names = new Map(people.map((p) => [p.id, p.is_coach ? coachName : p.first_name]));
  const coaches = new Set(people.filter((p) => p.is_coach).map((p) => p.id));
  const newest = posts.at(-1)?.id;

  useEffect(() => {
    const t = setInterval(() => router.refresh(), 15000);
    return () => clearInterval(t);
  }, [router]);
  useEffect(() => {
    if (!readOnly) void markGroupRead(groupId);
  }, [newest, groupId, readOnly]);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [posts.length]);

  function send(attachment?: { path: string; type: "image" | "video" }) {
    const body = text.trim();
    if (!body && !attachment) return;
    setError(null);
    start(async () => {
      const r = await sendGroupMessage({ groupId, body: body || null, attachment_path: attachment?.path ?? null, attachment_type: attachment?.type ?? null });
      if (r.error) setError(r.error);
      else {
        setText("");
        router.refresh();
      }
    });
  }

  function onFile(file: File | undefined) {
    if (!file) return;
    const type = file.type.startsWith("video") ? "video" : "image";
    setError(null);
    start(async () => {
      const up = await uploadFile("group-files", groupId, file, type === "video" ? 50 : 20);
      if (up.error || !up.path) return setError(up.error ?? "Upload failed.");
      send({ path: up.path, type });
    });
  }

  function confirm() {
    if (!ask) return;
    const a = ask;
    setAsk(null);
    start(async () => {
      const r = a.kind === "delete" ? await deleteGroupMessage(a.id) : await flagGroupMessage(a.id);
      if (r.error) setError(r.error);
      else if (a.kind === "flag") setNote(`Thanks, that's been passed to ${coachName}.`);
      router.refresh();
    });
  }

  const time = (d: string) => new Date(d).toLocaleString("en-GB", { weekday: "short", hour: "numeric", minute: "2-digit", timeZone });

  return (
    <div className="chat">
      <div className="chat-list">
        {!posts.length ? <p className="muted small">Nothing here yet. Say hello to the group.</p> : null}
        {posts.map((m) => {
          const mine = m.sender_id === meId;
          const fromCoach = coaches.has(m.sender_id);
          const canDelete = !readOnly && (coach || mine);
          const canFlag = !readOnly && !coach && !mine && !fromCoach;
          return (
            <div key={m.id} className={`bubble${mine ? " me" : ""}${fromCoach && !mine ? " coachpost" : ""}`}>
              {!mine ? <span className="who">{fromCoach ? `${names.get(m.sender_id) ?? coachName} · coach` : names.get(m.sender_id) ?? "Former member"}</span> : null}
              {m.url && m.attachment_type === "image" ? (
                <a href={m.url} target="_blank" rel="noopener">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={m.url} alt="Photo" />
                </a>
              ) : null}
              {m.url && m.attachment_type === "video" ? <video src={m.url} controls playsInline preload="metadata" /> : null}
              {m.body ? <MessageText body={m.body} client={!coach} /> : null}
              <small suppressHydrationWarning>
                {time(m.created_at)}
                {canDelete || canFlag ? (
                  <>
                    {" · "}
                    {ask?.id === m.id ? (
                      <>
                        <button type="button" className="link small" onClick={confirm} disabled={busy}>
                          {ask.kind === "delete" ? "Yes, delete" : `Yes, flag to ${coachName}`}
                        </button>
                        {" · "}
                        <button type="button" className="link small" onClick={() => setAsk(null)}>
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button type="button" className="link small" onClick={() => setAsk({ id: m.id, kind: canDelete ? "delete" : "flag" })}>
                        {canDelete ? "Delete" : "Flag"}
                      </button>
                    )}
                  </>
                ) : null}
              </small>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>
      {note ? <p className="alert ok small">{note}</p> : null}
      {error ? (
        <p className="alert error small" role="alert">
          {error}
        </p>
      ) : null}
      {canPost && !readOnly ? (
        <div className="chat-input">
          <input ref={fileRef} type="file" accept="image/*,video/*" hidden onChange={(e) => (onFile(e.target.files?.[0]), (e.target.value = ""))} />
          <button className="iconbtn" type="button" onClick={() => fileRef.current?.click()} aria-label="Add a photo or video" disabled={busy}>
            📎
          </button>
          {coach ? <TourLinkButton onInsert={(t) => setText((cur) => (cur.trim() ? `${cur.replace(/\s+$/, "")}\n${t}` : t))} /> : null}
          <textarea
            className="ctl"
            rows={1}
            value={text}
            placeholder="Message the group"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(pointer: fine)").matches) {
                e.preventDefault();
                send();
              }
            }}
          />
          <button className="btn primary" type="button" onClick={() => send()} disabled={busy || !text.trim()}>
            {busy ? "…" : "Send"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
