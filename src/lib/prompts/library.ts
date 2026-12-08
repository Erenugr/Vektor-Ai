import type { PromptCategory, PromptTemplate } from "@/types/chat";

const CUSTOM_PROMPTS_KEY = "vektor_ai_custom_prompts_v1";

export const PROMPT_CATEGORIES: PromptCategory[] = [
  "Kodlama",
  "Analiz",
  "Yazım",
  "Sistem",
];

export const BUILTIN_PROMPTS: PromptTemplate[] = [
  {
    id: "builtin-code-review",
    command: "/kod-incele",
    title: "Kıdemli Kod İncelemesi",
    description: "Güvenlik açıkları, performans darboğazları ve temiz kod önerileri",
    category: "Kodlama",
    recommendedModelId: "or-nemotron-ultra-550b",
    content:
      "Aşağıdaki kodu (veya eklediğim dosyayı) kıdemli bir yazılım mühendisi gözüyle incele:\n1. Kritik hata veya güvenlik açıkları\n2. Performans / bellek iyileştirmeleri\n3. Okunabilirlik ve mimari öneriler\n4. İyileştirilmiş güncel kod örneği\n\nKod:\n",
  },
  {
    id: "builtin-debug",
    command: "/hata-ayikla",
    title: "Kök Neden Hata Analizi",
    description: "Hata mesajını analiz edip kesin çözüm ve doğrulama adımı üretir",
    category: "Kodlama",
    recommendedModelId: "gemini-3-flash-preview",
    content:
      "Karşılaştığım hatanın kök nedenini adım adım analiz et, neden oluştuğunu kısaca açıkla ve doğrudan uygulanabilir çözüm kodunu ver:\n\nHata / Beklenmeyen Davranış:\n",
  },
  {
    id: "builtin-sql",
    command: "/sql-tasarla",
    title: "PostgreSQL & RLS Şema Üretici",
    description: "İndeksler ve Row Level Security politikalarıyla üretim SQL'i",
    category: "Sistem",
    recommendedModelId: "or-nemotron-ultra-550b",
    content:
      "Aşağıdaki ihtiyaç için Supabase / PostgreSQL uyumlu üretim kalitesinde SQL şeması oluştur. İlişkileri, indeksleri, `updated_at` tetikleyicisini ve sıkı Row Level Security (RLS) politikalarını ekle:\n\nGereksinim:\n",
  },
  {
    id: "builtin-tests",
    command: "/test-yaz",
    title: "Birim & Sınır Durum Testleri",
    description: "Mutlu yol, hata durumları ve uç senaryolar için test paketi",
    category: "Kodlama",
    recommendedModelId: "groq-qwen3.8-27b",
    content:
      "Aşağıdaki fonksiyon/bileşen için Vitest / Jest formatında kapsamlı birim testleri yaz. Özellikle boş girdi, hatalı tip ve sınır (edge-case) senaryolarını kapsa:\n\nKod:\n",
  },
  {
    id: "builtin-summary",
    command: "/ozetle",
    title: "Yönetici Özeti & Aksiyon Planı",
    description: "Uzun metin veya belgeyi 5 net madde ve aksiyon listesine dönüştürür",
    category: "Analiz",
    recommendedModelId: "gemini-3.1-flash-lite",
    content:
      "Verdiğim metni (veya eklediğim belgeyi) Türkçe olarak şu yapıda özetle:\n- **Tek Cümlelik Özet**\n- **Öne Çıkan 5 Bulgu**\n- **Riskler / Eksikler**\n- **Somut Aksiyon Adımları**\n\nİçerik:\n",
  },
  {
    id: "builtin-architecture",
    command: "/mimari",
    title: "Mimari & Teknoloji Karşılaştırması",
    description: "Alternatifleri tablo halinde kıyaslar ve net öneri sunar",
    category: "Sistem",
    recommendedModelId: "gemini-3-flash-preview",
    content:
      "Aşağıdaki teknik karar için en güçlü 3 yaklaşımı performans, maliyet, bakım kolaylığı ve ölçeklenebilirlik kriterleriyle tablo halinde karşılaştır ve tek bir net öneri seç:\n\nKarar / Problem:\n",
  },
  {
    id: "builtin-translate",
    command: "/ceviri",
    title: "Doğal Teknik Çeviri (TR ↔ EN)",
    description: "Teknik terimleri bozmadan akıcı Türkçe veya İngilizce çeviri",
    category: "Yazım",
    recommendedModelId: "groq-qwen3.8-27b",
    content:
      "Aşağıdaki metni anlamını, teknik doğruluğunu ve doğal üslubunu koruyarak çevir (Türkçeyse profesyonel İngilizceye, İngilizceyse akıcı Türkçeye):\n\nMetin:\n",
  },
  {
    id: "builtin-email",
    command: "/eposta",
    title: "Profesyonel İş E-postası",
    description: "Net, nazik ve harekete geçirici iş e-postası taslağı",
    category: "Yazım",
    recommendedModelId: "gemini-3.1-flash-lite",
    content:
      "Aşağıdaki konu için net bir konu satırı ve profesyonel, özlü bir Türkçe iş e-postası taslağı hazırla:\n\nKonu / Bağlam:\n",
  },
];

export function normalizeCommand(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^\/+/, "")
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9çğıöşü_-]/g, "");
  return `/${cleaned || "komut"}`;
}

export function loadCustomPrompts(): PromptTemplate[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_PROMPTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as PromptTemplate[];
  } catch {
    return [];
  }
}

export function saveCustomPrompts(prompts: PromptTemplate[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CUSTOM_PROMPTS_KEY, JSON.stringify(prompts));
  } catch {
    // Ignore storage quota errors
  }
}
