"use client";

// The coach looking at a client's app: everything is read only, except a workout they're logging with the client.
// Worked out here from the current address, because the layout isn't drawn again when moving between pages, so a
// workout opened from Train stayed locked until the page was refreshed.
import { usePathname } from "next/navigation";

const useLogging = () => /^\/app\/train\/[0-9a-f-]{36}$/i.test(usePathname() ?? "");

/** The strip at the top saying whose app this is, and whether it can be changed. */
export function ViewBar({ name }: { name: string }) {
  return useLogging() ? (
    <div className="modebar view">
      <b>Logging for {name}.</b> Finish workout saves it to their Recent workouts.
    </div>
  ) : (
    <div className="modebar view">
      <b>Viewing as {name}.</b> Read only. To log a workout with them, tap Start on a session in Train.
    </div>
  );
}

/** Locks every box and button on the page, unless a workout is being logged. */
export function ViewLock({ children }: { children: React.ReactNode }) {
  return (
    <fieldset disabled={!useLogging()} className="readonly">
      {children}
    </fieldset>
  );
}
