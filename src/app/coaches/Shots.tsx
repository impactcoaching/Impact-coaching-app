/* eslint-disable @next/next/no-img-element */
import type { Shot } from "@/lib/coach-tour";

export function Phone({ shot, eager }: { shot: Shot; eager?: boolean }) {
  return (
    <figure className="cw-phone">
      <img src={shot.src} alt={shot.alt} width={780} height={1688} loading={eager ? "eager" : "lazy"} />
    </figure>
  );
}

export function Laptop({ shot, eager }: { shot: Shot; eager?: boolean }) {
  return (
    <figure className="cw-laptop">
      <div className="cw-laptop-bar" aria-hidden>
        <i />
        <i />
        <i />
      </div>
      <img src={shot.src} alt={shot.alt} width={1600} height={1000} loading={eager ? "eager" : "lazy"} />
    </figure>
  );
}
