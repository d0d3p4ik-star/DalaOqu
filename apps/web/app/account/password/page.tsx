import { getT } from "@/lib/i18n/server";
import { Card, CardBody } from "@/components/ui/card";
import { PasswordForm } from "../password-form";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t("auth.account.forcedTitle") };
}

export default async function ForcedPasswordPage() {
  const { t } = await getT();
  return (
    <div className="mx-auto max-w-lg">
      <h1 className="text-[22px] font-semibold tracking-[-0.02em]">{t("auth.account.forcedTitle")}</h1>
      <p className="mt-1.5 text-[14px] text-muted">{t("auth.account.forcedText")}</p>
      <Card className="mt-6">
        <CardBody className="py-5">
          <PasswordForm forced />
        </CardBody>
      </Card>
    </div>
  );
}
