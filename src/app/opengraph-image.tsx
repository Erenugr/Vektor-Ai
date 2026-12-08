import { ImageResponse } from "next/og";

export const size = {
  width: 1200,
  height: 630,
};

export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background:
            "radial-gradient(circle at 85% 15%, rgba(56,189,248,0.22), transparent 45%), radial-gradient(circle at 15% 85%, rgba(34,197,94,0.20), transparent 45%), #090d16",
          color: "#f8fafc",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
          <div
            style={{
              width: "56px",
              height: "56px",
              borderRadius: "14px",
              background: "#11192b",
              border: "2px solid rgba(56,189,248,0.5)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "28px",
              fontWeight: 800,
              color: "#22c55e",
            }}
          >
            V
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <span style={{ fontSize: "30px", fontWeight: 700 }}>Vektor AI</span>
            <span
              style={{
                fontSize: "16px",
                fontWeight: 600,
                color: "#4ade80",
                background: "rgba(34,197,94,0.15)",
                border: "1px solid rgba(34,197,94,0.35)",
                borderRadius: "8px",
                padding: "4px 10px",
              }}
            >
              BETA
            </span>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontSize: "60px",
              fontWeight: 700,
              lineHeight: 1.12,
              letterSpacing: "-0.02em",
            }}
          >
            <span>Çok Modelli Yapay Zekâ</span>
            <span>Çalışma Alanı</span>
          </div>
          <div
            style={{
              fontSize: "24px",
              color: "#94a3b8",
              maxWidth: "880px",
              lineHeight: 1.45,
            }}
          >
            Google Gemini, Groq Cloud, OpenRouter ve Cloudflare FLUX Görsel
            Stüdyosu tek hızlı arayüzde.
          </div>
        </div>

        <div style={{ display: "flex", gap: "14px" }}>
          {["Google Gemini", "Groq Cloud", "OpenRouter", "FLUX Stüdyo"].map(
            (pill) => (
              <div
                key={pill}
                style={{
                  fontSize: "18px",
                  color: "#e2e8f0",
                  background: "rgba(19, 28, 46, 0.9)",
                  border: "1px solid #243557",
                  borderRadius: "999px",
                  padding: "10px 20px",
                }}
              >
                {pill}
              </div>
            )
          )}
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
