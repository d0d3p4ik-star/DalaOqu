import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import path from "node:path";

export const alt = "DalaOqu — programming exams with automatic code judging";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Social preview card (Telegram, WhatsApp, Instagram links, Google). */
export default async function OgImage() {
  const icon = await readFile(path.join(process.cwd(), "app", "icon.png"));
  const src = `data:image/png;base64,${icon.toString("base64")}`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#F5F5F1", padding: 72, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} width={96} height={96} alt="" style={{ borderRadius: 16 }} />
          <div style={{ display: "flex", fontSize: 64, fontWeight: 700, color: "#171A18" }}>
            Dala<span style={{ color: "#245B43" }}>Oqu</span>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: 60, fontWeight: 700, color: "#171A18", lineHeight: 1.1 }}>Programming exams with automatic code judging</div>
          <div style={{ fontSize: 30, color: "#5B625D" }}>C++ · Python · problem bank · live monitoring · analytics — for schools</div>
        </div>
        <div style={{ display: "flex", fontSize: 24, color: "#5B625D" }}>RU · KZ · EN</div>
      </div>
    ),
    size,
  );
}
