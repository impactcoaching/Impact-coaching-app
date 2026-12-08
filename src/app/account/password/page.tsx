import { Brand } from "@/components/Brand";
import { AuthForm } from "@/components/AuthForm";
import { setPassword } from "@/app/actions/account";
import { createClient } from "@/lib/supabase/server";
import { needsSecondStep, verifyPath } from "@/lib/mfa";
import { redirect } from "next/navigation";

export default async function NewPasswordPage() {
  // With two-step sign-in on, a reset link alone isn't enough to change the password: enter the code first.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user && (await needsSecondStep(supabase, user))) redirect(verifyPath("/account/password"));
  return (
    <main className="narrow">
      <Brand sub="COACHING" />
      <h1>
        New
        <span>password</span>
      </h1>
      <div className="card">
        <AuthForm action={setPassword} submit="Save password" fields={[{ name: "password", label: "New password", type: "password", autoComplete: "new-password", hint: "At least 10 characters." }]} />
      </div>
    </main>
  );
}
