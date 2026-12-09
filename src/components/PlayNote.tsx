import { getBrand } from "@/lib/brand-server";

/**
 * Shown only inside the Google Play app, in place of prices and buy buttons. Google allows us to say where to go,
 * but not to link to it, so the address is plain text on purpose.
 */
export async function PlayNote({ children, card = true }: { children?: React.ReactNode; card?: boolean }) {
  const { SITE_DOMAIN } = await getBrand();
  const text = children ?? (
    <>
      Plans and joining are on our website. Visit <b>{SITE_DOMAIN}</b> in your browser, then sign in here with the same email.
    </>
  );
  return (
    <div className="play-only">
      <p className={card ? "card small" : "small"} style={{ margin: 0 }}>
        <span>{text}</span>
      </p>
    </div>
  );
}
