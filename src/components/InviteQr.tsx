"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

/** The invite link as a QR code, for a client standing next to the coach: they scan it with their phone camera. */
export function InviteQr({ link }: { link: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(link, { margin: 2, width: 480, errorCorrectionLevel: "M" }).then(
      (url) => live && setSrc(url),
      () => live && setSrc(null),
    );
    return () => {
      live = false;
    };
  }, [link]);
  if (!src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="QR code for their sign-up link" width={200} height={200} style={{ borderRadius: 12, background: "#fff", alignSelf: "flex-start" }} />
  );
}
