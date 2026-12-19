import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/server/session";
import { getT } from "@/lib/i18n/server";
import { AccountView } from "./account-view";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t("nav.account") };
}

export default async function AccountPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/account/password");
  return (
    <AccountView
      user={{
        fullName: user.fullName,
        email: user.email,
        username: user.username,
        role: user.role,
        school: user.school?.name ?? null,
        mfaEnabled: user.mfaEnabled,
      }}
    />
  );
}
