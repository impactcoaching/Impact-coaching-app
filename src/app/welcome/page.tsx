import { redirect } from "next/navigation";
import { Brand } from "@/components/Brand";
import { SignOutLink } from "@/components/AccountLinks";
import { requireProfile } from "@/lib/auth";
import { IntakeForm } from "./IntakeForm";

export default async function WelcomePage() {
  const { profile, user } = await requireProfile();
  if (profile.role === "coach") redirect("/coach");
  if (profile.status !== "signing_up") redirect("/app");
  if (profile.coach_id === null) redirect("/coaches/finish"); // signed up on the coach page (0080)
  const firstName = (profile.full_name ?? "").split(" ")[0] || "there";
  return (
    <main className="narrow">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <Brand sub="COACHING" />
        <SignOutLink />
      </div>
      <IntakeForm firstName={firstName} start={user.user_metadata?.start === "trial" ? "trial" : user.user_metadata?.start === "self" ? "self" : "apply"} />
    </main>
  );
}
