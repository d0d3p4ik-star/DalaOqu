import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { getT } from "@/lib/i18n/server";
import { Providers } from "@/components/providers";
import { CREATOR_INSTAGRAM } from "@/components/brand";
import { siteUrl } from "@/lib/seo";
import "./globals.css";

const inter = Inter({ subsets: ["latin", "cyrillic", "cyrillic-ext"], variable: "--font-inter", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin", "cyrillic", "cyrillic-ext"], variable: "--font-mono-face", display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: "DalaOqu", template: "%s · DalaOqu" },
    description: t("public.seo.description"),
    keywords: t("public.seo.keywords").split(",").map((k) => k.trim()).filter(Boolean),
    applicationName: "DalaOqu",
    authors: [{ name: "Amir Yermayan", url: CREATOR_INSTAGRAM }],
    creator: "Amir Yermayan",
    publisher: "DalaOqu",
    category: "education",
    robots: { index: true, follow: true },
    ...(process.env.GOOGLE_SITE_VERIFICATION || process.env.YANDEX_VERIFICATION
      ? { verification: { google: process.env.GOOGLE_SITE_VERIFICATION, yandex: process.env.YANDEX_VERIFICATION } }
      : {}),
  };
}

export const viewport: Viewport = { themeColor: "#F5F5F1" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { locale, dict } = await getT();
  return (
    <html lang={locale} className={`${inter.variable} ${mono.variable}`}>
      <body className="min-h-screen">
        <Providers locale={locale} dict={dict}>
          {children}
        </Providers>
      </body>
    </html>
  );
}
