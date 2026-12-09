import Link from "next/link";
import { requireCoach } from "@/lib/auth";
import { getBrand } from "@/lib/brand-server";
import { InstallGuide } from "./InstallGuide";

export default async function CoachInstall() {
  await requireCoach();
  const { BRAND_SHORT, SITE_DOMAIN, ICON_DIR } = await getBrand();
  return (
    <>
      <Link href="/coach" className="small">
        ← Dashboard
      </Link>
      <span className="eyebrow">Get set up</span>
      <h1>Put the app on your phone</h1>
      <InstallGuide site={SITE_DOMAIN} name={BRAND_SHORT} icon={`${ICON_DIR}/apple-icon.png`} />
    </>
  );
}
