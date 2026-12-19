"use client";
import { MotionConfig } from "framer-motion";
import { I18nProvider } from "@/lib/i18n/client";
import { ToastProvider } from "@/components/ui/toast";
import type { Dict, Locale } from "@/lib/i18n/config";

export function Providers({ locale, dict, children }: { locale: Locale; dict: Dict; children: React.ReactNode }) {
  return (
    <I18nProvider locale={locale} dict={dict}>
      <MotionConfig reducedMotion="user">
        <ToastProvider>{children}</ToastProvider>
      </MotionConfig>
    </I18nProvider>
  );
}
