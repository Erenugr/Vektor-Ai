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
            <span>Yeni Nesil Yapay Zekâ</span>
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
            Vektor Flash, Vektor Codex, Vektor Vision ve Vektor Video stüdyoları
            tek hızlı platformda.
          </div>
        </div>

        <div style={{ display: "flex", gap: "14px" }}>
          {["Vektor Flash", "Vektor Codex", "Vektor Vision", "Vektor Video"].map(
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
