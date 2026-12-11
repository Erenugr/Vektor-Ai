import type { AIProviderId } from "@/types/chat";

export type CodexEngineId =
  | "codex-pro"
  | "codex-architect"
  | "codex-turbo"
  | "codex-q";

export interface CodexEngineConfig {
  id: CodexEngineId;
  name: string;
  badge: string;
  tagline: string;
  contextWindow: string;
  provider: AIProviderId;
  modelId: string;
  maxOutputTokens: number;
  fallbackChain: Array<{ provider: AIProviderId; modelId: string }>;
}

/**
 * Best live-verified coding models mapped cleanly under Vektor Codex branding.
 * Every engine has a multi-provider fallback chain so code generation stays resilient.
 */
export const CODEX_ENGINES: CodexEngineConfig[] = [
  {
    id: "codex-pro",
    name: "Vektor Codex Pro",
    badge: "En İyi Kod",
    tagline:
      "Tam yığın arayüzler, çok dosyalı web uygulamaları ve temiz canlı önizleme için en güçlü motor.",
    contextWindow: "1M",
    provider: "google",
    modelId: "gemini-3-flash-preview",
    maxOutputTokens: 32768,
    fallbackChain: [
      { provider: "openrouter", modelId: "nvidia/nemotron-3-ultra-550b-a55b:free" },
      { provider: "groq", modelId: "openai/gpt-oss-120b" },
      { provider: "groq", modelId: "qwen/qwen3.8-27b" },
      { provider: "openrouter", modelId: "nvidia/nemotron-3.5-lightning:free" },
    ],
  },
  {
    id: "codex-architect",
    name: "Vektor Codex Architect",
    badge: "Derin Mimari",
    tagline:
      "Karmaşık algoritmalar, veri yapıları, sistem mimarisi ve ileri seviye refactoring motoru.",
    contextWindow: "1M",
    provider: "openrouter",
    modelId: "nvidia/nemotron-3-ultra-550b-a55b:free",
    maxOutputTokens: 16384,
    fallbackChain: [
      { provider: "google", modelId: "gemini-3-flash-preview" },
      { provider: "groq", modelId: "openai/gpt-oss-120b" },
      { provider: "groq", modelId: "qwen/qwen3.8-27b" },
    ],
  },
  {
    id: "codex-turbo",
    name: "Vektor Codex Turbo",
    badge: "Yüksek Hız",
    tagline:
      "Saniyeler içinde çalışan prototip, komponent ve etkileşimli araç üretimi.",
    contextWindow: "131K",
    provider: "groq",
    modelId: "openai/gpt-oss-120b",
    maxOutputTokens: 16384,
    fallbackChain: [
      { provider: "groq", modelId: "qwen/qwen3.8-27b" },
      { provider: "google", modelId: "gemini-3-flash-preview" },
      { provider: "openrouter", modelId: "nvidia/nemotron-3.5-lightning:free" },
    ],
  },
  {
    id: "codex-q",
    name: "Vektor Codex Q",
    badge: "Anlık Düzenleme",
    tagline:
      "Hızlı kod düzenleme, hata ayıklama ve mikro bileşen geliştirmeleri için ultra düşük gecikme.",
    contextWindow: "131K",
    provider: "groq",
    modelId: "qwen/qwen3.8-27b",
    maxOutputTokens: 16384,
    fallbackChain: [
      { provider: "groq", modelId: "openai/gpt-oss-120b" },
      { provider: "google", modelId: "gemini-3-flash-preview" },
    ],
  },
];

export const DEFAULT_CODEX_ENGINE_ID: CodexEngineId = "codex-pro";

export function getCodexEngine(id?: string | null): CodexEngineConfig {
  return (
    CODEX_ENGINES.find((e) => e.id === id) ?? CODEX_ENGINES[0]
  );
}

export interface CodexStarterPreset {
  id: string;
  title: string;
  subtitle: string;
  tag: string;
  prompt: string;
}

export const CODEX_STARTER_PRESETS: CodexStarterPreset[] = [
  {
    id: "saas-dashboard",
    title: "Kripto & Finans Paneli",
    subtitle: "Canlı grafikler, portföy kartları ve karanlık UI",
    tag: "Dashboard",
    prompt:
      "Modern, koyu temalı bir Kripto & Finans Portföy Dashboard uygulaması yaz. Üstte toplam bakiye, 24s değişim, aktif pozisyon kartları; ortada interaktif SVG/Canvas canlı fiyat grafiği (1G/1H/1A/1Y geçişli); altta filtrelenebilir varlık tablosu ve al/sat simülasyon modalı olsun.",
  },
  {
    id: "arcade-game",
    title: "Neon Uzay / Arcade Oyunu",
    subtitle: "60 FPS Canvas, skor tablosu ve ses efektleri",
    tag: "Oyun",
    prompt:
      "HTML5 Canvas ile 60 FPS çalışan modern bir Neon Cyber-Snake veya Space Shooter oyunu yap. Klavye (WASD / yön tuşları) ve mobil dokunmatik kontroller, parçacık efektleri, seviye hızlanması, localStorage en yüksek skor kaydı, duraklatma ve yeniden başlatma ekranı olsun.",
  },
  {
    id: "landing-page",
    title: "SaaS Ürün Açılış Sayfası",
    subtitle: "Hero, fiyatlandırma geçişi, SSS ve animasyonlar",
    tag: "Web UI",
    prompt:
      "Yapay zekâ destekli bir geliştirici aracı için üst düzey, modern bir SaaS açılış sayfası tasarla. Cam efektli navbar, etkileyici hero bölümü, özellikler ızgarası, Aylık/Yıllık geçişli 3 paketli fiyatlandırma bölümü, interaktif SSS akordeonu ve bülten kayıt formu içersin.",
  },
  {
    id: "pomodoro-kanban",
    title: "Odak & Kanban Stüdyosu",
    subtitle: "Pomodoro sayacı, sürükle-bırak görev panosu",
    tag: "Üretkenlik",
    prompt:
      "Tek ekranda çalışan modern bir Odak Zamanlayıcı (Pomodoro) ve Kanban Görev Panosu uygulaması yaz. Görev ekleme/silme/durum değiştirme (Yapılacak, Devam Ediyor, Tamamlandı), öncelik etiketleri, animasyonlu dairesel geri sayım sayacı, istatistik özeti ve localStorage kalıcılığı olsun.",
  },
];

export const CODEX_QUICK_REFINEMENTS: string[] = [
  "Tasarımı daha modern ve mikro-animasyonlu hale getir",
  "Mobil ve tablet görünümünü kusursuzlaştır",
  "Karanlık / Aydınlık tema geçiş butonu ekle",
  "Örnek verileri zenginleştir ve arama/filtre ekle",
  "Kod kalitesini artır ve olası hataları temizle",
];

export interface CodexWorkspaceFile {
  path: string;
  content: string;
  language: string;
}

export const INITIAL_CODEX_FILES: CodexWorkspaceFile[] = [
  {
    path: "index.html",
    language: "html",
    content: `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Vektor Codex — Başlangıç</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="shell">
    <div class="badge">
      <span class="dot"></span>
      <span>Vektor Codex Canlı Önizleme Hazır</span>
    </div>
    <h1>Fikrini yaz, <span>anında çalışan koda</span> dönüştürelim.</h1>
    <p class="subtitle">
      Sol panelden ne geliştirmek istediğini Türkçe veya İngilizce anlat; kodlar çoklu dosya halinde
      üretilir ve burada canlı olarak çalışır.
    </p>

    <div class="demo-card">
      <div class="counter-label">Etkileşimli Canlı Sayaç</div>
      <div class="counter-value" id="counterValue">0</div>
      <div class="actions">
        <button id="decBtn" class="btn ghost">-1 Azalt</button>
        <button id="incBtn" class="btn primary">+1 Artır</button>
        <button id="resetBtn" class="btn ghost">Sıfırla</button>
      </div>
    </div>
  </main>
  <script src="app.js"></script>
</body>
</html>`,
  },
  {
    path: "styles.css",
    language: "css",
    content: `:root {
  color-scheme: dark;
  --bg: #070b14;
  --panel: #10182b;
  --border: #1e2d4d;
  --text: #f8fafc;
  --muted: #94a3b8;
  --accent: #22c55e;
  --violet: #8b5cf6;
}

* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

body {
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  background:
    radial-gradient(circle at 20% 20%, rgba(139, 92, 246, 0.16), transparent 45%),
    radial-gradient(circle at 80% 80%, rgba(34, 197, 94, 0.14), transparent 45%),
    var(--bg);
  color: var(--text);
}

.shell {
  width: 100%;
  max-width: 560px;
  text-align: center;
}

.badge {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 14px;
  border-radius: 999px;
  border: 1px solid rgba(34, 197, 94, 0.35);
  background: rgba(34, 197, 94, 0.1);
  color: #86efac;
  font-size: 12px;
  font-weight: 600;
  margin-bottom: 20px;
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 0 12px var(--accent);
}

h1 {
  font-size: clamp(1.75rem, 4vw, 2.4rem);
  line-height: 1.2;
  letter-spacing: -0.025em;
  margin-bottom: 12px;
}

h1 span {
  background: linear-gradient(90deg, #4ade80, #38bdf8, #a78bfa);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.subtitle {
  color: var(--muted);
  font-size: 14px;
  line-height: 1.65;
  margin-bottom: 28px;
}

.demo-card {
  background: rgba(16, 24, 43, 0.85);
  border: 1px solid var(--border);
  border-radius: 20px;
  padding: 28px;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.4);
}

.counter-label {
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--muted);
  margin-bottom: 8px;
}

.counter-value {
  font-size: 56px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  margin-bottom: 20px;
  color: #f8fafc;
}

.actions {
  display: flex;
  justify-content: center;
  gap: 10px;
  flex-wrap: wrap;
}

.btn {
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 10px 18px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: transform 0.15s ease, background 0.15s ease, border-color 0.15s ease;
}

.btn:active {
  transform: scale(0.97);
}

.btn.primary {
  background: var(--accent);
  border-color: var(--accent);
  color: #052e16;
}

.btn.primary:hover {
  background: #4ade80;
}

.btn.ghost {
  background: #0b1222;
  color: #e2e8f0;
}

.btn.ghost:hover {
  border-color: #38bdf8;
  background: #14203a;
}`,
  },
  {
    path: "app.js",
    language: "javascript",
    content: `const valueEl = document.getElementById("counterValue");
const incBtn = document.getElementById("incBtn");
const decBtn = document.getElementById("decBtn");
const resetBtn = document.getElementById("resetBtn");

let count = 0;

function render() {
  if (!valueEl) return;
  valueEl.textContent = String(count);
  valueEl.style.color =
    count > 0 ? "#4ade80" : count < 0 ? "#fb7185" : "#f8fafc";
}

incBtn?.addEventListener("click", () => {
  count += 1;
  console.log("Sayaç artırıldı:", count);
  render();
});

decBtn?.addEventListener("click", () => {
  count -= 1;
  console.log("Sayaç azaltıldı:", count);
  render();
});

resetBtn?.addEventListener("click", () => {
  count = 0;
  console.info("Sayaç sıfırlandı.");
  render();
});

console.info("Vektor Codex başlangıç projesi yüklendi.");`,
  },
];
