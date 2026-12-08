# Vektor AI

Google Gemini, Groq Cloud, OpenRouter Free, Cloudflare Workers AI, Supabase ve Upstash Redis ile güçlendirilmiş tam donanımlı, çok modelli yapay zekâ çalışma alanı.

---

## Tamamlanan Fazlar (Faz 1 – Faz 4)

### Faz 1 — Çok Modelli Sohbet & Supabase Auth ✅
- **Next.js 16 (App Router, Turbopack) + TypeScript + Tailwind CSS v4** (OLED Karanlık Tema)
- **3 AI Sağlayıcısı & Canlı Doğrulanmış 8 Model:**
  - **Google Gemini (Görsel + PDF destekli):** `gemini-3.1-flash-lite` *(Varsayılan)*, `gemini-3-flash-preview`
  - **Groq Cloud (Ultra Hızlı):** `qwen/qwen3.8-27b`, `openai/gpt-oss-120b`, `openai/gpt-oss-20b`
  - **OpenRouter Free (Kodlama & 550B):** `nvidia/nemotron-3-ultra-550b-a55b:free`, `nvidia/nemotron-3.5-lightning:free`, `recursive/flint-v1.1:free`
- Gerçek zamanlı akış (streaming), reasoning modelleri için açılır-kapanır **Düşünme Süreci**, GFM Markdown + sözdizimi vurgulamalı kod blokları + tek tık kopyalama, durdurma, yeniden üretme ve **Sistem Komutu (Asistan Rolü)**
- Supabase Auth (`/auth`), RLS korumalı bulut sohbet geçmişi ve misafir/yerel (`localStorage`) çalışma modu

### Faz 2 — Multimodal, Prompt Kütüphanesi & Üretkenlik ✅
- Dosya seçici, **sürükle-bırak** ve **`Ctrl+V` görsel yapıştırma** (Görsel & PDF → otomatik Gemini yönlendirmesi; kod/metin dosyaları → tüm sağlayıcılar) + tam ekran Lightbox
- **Prompt Kütüphanesi & `/` Hızlı Komutları:** 8 hazır Türkçe şablon + kişisel `/komut` ekleme/silme + sohbet kutusunda `/` otomatik tamamlama
- **`Ctrl+K` Global Komut Paleti:** Sohbetler, modeller, şablonlar ve aksiyonlar arasında klavye araması
- **Dışa Aktarma & Mesaj Düzenleme:** Markdown (`.md`), JSON (`.json`), panoya kopyalama ve kullanıcı mesajı düzenleyip dallandırma

### Faz 3 — Görsel Üretim Stüdyosu (Cloudflare Workers AI) ✅
- **`/studio` Görsel Stüdyosu:** **FLUX.2 Klein 4B**, **FLUX.1 Schnell 12B**, **Leonardo Phoenix 1.0** (negatif prompt destekli), **Leonardo Lucid Origin**
- 4 en-boy oranı (`1:1`, `16:9`, `9:16`, `4:3`), 7 stil ön ayarı, **Türkçe → AI Prompt Zenginleştirici** ve **IndexedDB** tam çözünürlüklü yerel galeri (favoriler, arama, lightbox, indirme)

### Faz 4 — Upstash Redis Telemetri, Sınırsız Üretim & Vercel Yayını ✅
- **Sınırsız Üretim Modu (Varsayılan):** `ENABLE_RATE_LIMITS=false` varsayılanıyla sohbet, FLUX görsel üretimi, Gemini Neural TTS seslendirme ve YouTube video üretiminde yapay kota sınırı yoktur; Upstash Redis canlı sağlık + günlük kullanım telemetrisini tutmaya devam eder.
- **İsteğe Bağlı Kayan Pencere Koruması:** İstenirse `ENABLE_RATE_LIMITS=true` ile sohbet (`15/30 istek / 10 dk`), görsel (`6/12 görsel / saat`), günlük global tavan (`DAILY_GLOBAL_CHAT_CAP`, `DAILY_GLOBAL_IMAGE_CAP`) ve `REQUIRE_AUTH=true` devreye alınabilir.
- **Sistem & Kota Paneli (`/status`):** Sınırsız üretim durumu, günlük kullanım sayacı, Upstash Redis gecikmesi (`ms`) ve 6 servisin anlık sağlık durumu
- **Üretim Güvenliği & SEO:** HTTP güvenlik başlıkları (`next.config.ts`), EU Frankfurt (`fra1`) `vercel.json`, `robots.txt` ve dinamik OpenGraph sosyal paylaşım görseli (`/opengraph-image`)

### YouTube Video Stüdyosu (`/youtube` — `youtube-agent-skill` + Gemini Neural TTS) ✅
- **Sınırsız Sesli Video Üretici (`9:16 Shorts` & `16:9 Yatay`):** 4–12 sahne başlangıç + **sınırsız sahne ekleme/sıralama/silme**, 5 skorlu kanca, başlık/kapak analizi, paralel Cloudflare FLUX sahne görselleri + **yazılı 1280×720 PNG kapak**
- **Gerçek AI Seslendirme & Sesli Video İhracı:** **Google Gemini 2.5 Flash Neural TTS** (6 stüdyo anlatıcı sesi, otomatik süre senkronu) + prosedürel arka plan müziği veya özel MP3/WAV + 4 **karaoke kelime vurgulu altyazı teması** + 4 sahne geçişi + tek dosyada ses+müzik+video **`.mp4` / `.webm`**, `.srt` ve `.md` indirme + **IndexedDB Kayıtlı Projelerim**
- **11 YouTube Agent Skill:** `/yt-script`, `/yt-package`, `/yt-shorts`, `/yt-plan`, `/yt-seo`, `/yt-chapters`, `/yt-edit`, `/yt-retention`, `/yt-viral`, `/yt-comment`, `/yt-audit` + kaydedilebilir **`voice.md`** kanal sesi profili
- **Anlık Analiz Araçları (API Harcamaz):** 21 Kanca Formüllü Hook Skorlayıcı, Başlık+Kapak Linter (40 krk mobil / 60 krk masaüstü önizleme), SRT Kurgu (EDL) & Bölüm Çıkarıcı ve Retention CSV Analizörü

---

## Yerel Çalıştırma

```bash
npm install
npm run dev
```

## Supabase Veritabanı Kurulumu (Tek Seferlik)

1. [Supabase Dashboard](https://supabase.com/dashboard) → **SQL Editor → New Query** ekranını aç.
2. [`supabase/schema.sql`](supabase/schema.sql) dosyasının tamamını yapıştırıp **Run** butonuna tıkla.

## Vercel'de Canlıya Alma (3 Adım)

1. Projeyi GitHub'daki özel `vektor-ai` repona gönder (`.env.local` ve `apiler.txt` zaten `.gitignore` içinde korunur).
2. [Vercel Dashboard](https://vercel.com/new) üzerinden reponu içe aktar (**Framework: Next.js**, bölge otomatik `fra1`).
3. **Settings → Environment Variables** kısmına `.env.example` içindeki 9 değişkeni ekle ve **Deploy** butonuna bas.
   *(İsteğe bağlı: Supabase Dashboard → Authentication → URL Configuration ekranında **Site URL** ve **Redirect URLs** listesine `https://<senin-alan-adin>.vercel.app/auth/callback` ekle.)*
