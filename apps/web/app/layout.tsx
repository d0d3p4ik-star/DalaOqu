import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { getT } from "@/lib/i18n/server";
import { Providers } from "@/components/providers";
import "./globals.css";

const inter = Inter({ subsets: ["latin", "cyrillic", "cyrillic-ext"], variable: "--font-inter", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin", "cyrillic"], variable: "--font-mono-face", display: "swap" });

export const metadata: Metadata = {
  title: { default: "DalaOqu", template: "%s · DalaOqu" },
  description: "DalaOqu — programming examinations and automatic code assessment for schools.",
  applicationName: "DalaOqu",
  authors: [{ name: "Amir Yermayan" }],
  creator: "Amir Yermayan • DalaOqu",
};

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
