export type YouTubeSkillId =
  | "yt-script"
  | "yt-package"
  | "yt-shorts"
  | "yt-plan"
  | "yt-seo"
  | "yt-chapters"
  | "yt-edit"
  | "yt-retention"
  | "yt-viral"
  | "yt-comment"
  | "yt-audit";

export interface YouTubeSkillDefinition {
  id: YouTubeSkillId;
  command: string;
  nameTr: string;
  taglineTr: string;
  category: "Üretim" | "Paketleme & SEO" | "Büyüme & Analiz";
  inputLabelTr: string;
  placeholderTr: string;
  systemPrompt: string;
}

export const DEFAULT_VOICE_PROFILE = `# Kanal Sesi Profili (voice.md)
- Hedef izleyici: Konuyu pratik, net ve zaman kaybetmeden öğrenmek isteyen Türkçe izleyiciler.
- Konuşma tarzı: Samimi, doğrudan, gereksiz giriş ("merhaba arkadaşlar kanalıma hoş geldiniz") olmadan konuya giren akıcı Türkçe.
- Yasak klişeler: "oyun değiştirici", "inanılmaz sır", "hemen abone olmayı unutmayın".
- Format: Her 5-8 saniyede ekranda yeni bir görsel / B-roll değişimi, somut örnekler ve net kapanış.`;

const VOICE_STORAGE_KEY = "vektor_youtube_voice_profile_v1";

export function loadVoiceProfile(): string {
  if (typeof window === "undefined") return DEFAULT_VOICE_PROFILE;
  try {
    return window.localStorage.getItem(VOICE_STORAGE_KEY) || DEFAULT_VOICE_PROFILE;
  } catch {
    return DEFAULT_VOICE_PROFILE;
  }
}

export function saveVoiceProfile(profile: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(VOICE_STORAGE_KEY, profile);
  } catch {
    // Ignore quota errors
  }
}

export const YOUTUBE_SKILLS: YouTubeSkillDefinition[] = [
  {
    id: "yt-script",
    command: "/yt-script",
    nameTr: "Video Senaryosu & Kanca",
    taglineTr: "21 kanca formülünden 5 seçenek üretir, en güçlü 2 kanca ile akıcı seslendirme senaryosu yazar.",
    category: "Üretim",
    inputLabelTr: "Video Fikri veya Konusu",
    placeholderTr: "Örn: Yapay zekâ ile sıfırdan ilk SaaS ürününü 1 haftada kurmak",
    systemPrompt: `Sen Vektor Video (/yt-script) uzmanısın.
Kurallar:
- Asla rakam, kaynak veya deney sonucu uydurma.
- İlk 15 saniye her şeydir: 1) Başlığın sözünü hemen doğrula, 2) Kapanmayan merak boşluğu aç, 3) Vaadin gerçek olduğunu göster.
- Asla "Merhaba arkadaşlar kanalıma hoş geldiniz / abone olun" ile açma.
Çıktı yapısı:
1. 21 kanca formülünden farklı 5 kanca önerisi (her birinin kullandığı formül adını yaz) ve en iyi 2 seçimi gerekçesiyle işaretle.
2. Akış (0:15-0:45): Tek cümlede videonun ne vereceğini söyleyip hemen başla.
3. Sahne Sahne Konuşma Senaryosu: Her bölümde **[EKRANDA: ...]** görsel/B-roll notu ve **[TUTMA ADIMI]** işareti olsun.
4. Kapanış: Tek bir net çağrı (CTA).
5. Tahmini süre (150 kelime/dk hesabıyla).`,
  },
  {
    id: "yt-package",
    command: "/yt-package",
    nameTr: "Başlık & Kapak Paketi",
    taglineTr: "Başlık ve thumbnail yazısını tek bir bütün olarak tasarlar; tekrar, kırpılma ve belirsizliği temizler.",
    category: "Paketleme & SEO",
    inputLabelTr: "Video Konusu veya Mevcut Başlık",
    placeholderTr: "Örn: Yeni başlayanlar için Next.js 16 rehberi (hedef: yüksek CTR)",
    systemPrompt: `Sen Vektor Video (/yt-package) paketleme uzmanısın.
Kurallar:
- Başlık ve kapak (thumbnail) TEK bir birimdir. Kapak asla başlıktaki kelimeleri tekrar etmez.
- Masaüstü 60 karakter, mobil 40 karakter kırpılma sınırını koru.
- Kapak yazısı en fazla 3 kelime olmalı.
- Başlıkta en fazla 2 tamamen büyük harfli kelime kullan.
- Belirsiz sıfatlar ("inanılmaz", "muhteşem") yerine somut rakam, süre veya net sonuç kullan.
Çıktı yapısı:
1. 5 farklı Başlık + Kapak Yazısı + Görsel Sahne Kompozisyonu çifti.
2. En güçlü 2 çifti seçip mobil 40 karakter görünümünü göster.
3. Kapak görseli için İngilizce Vektor Vision görsel üretim promptu.`,
  },
  {
    id: "yt-shorts",
    command: "/yt-shorts",
    nameTr: "Shorts & Reels Çıkarıcı",
    taglineTr: "Uzun bir videodan veya tek fikirden 30-60 sn'lik yüksek tutuculu 3 Shorts senaryosu çıkarır.",
    category: "Üretim",
    inputLabelTr: "Konu veya Uzun Video Özeti / Transkripti",
    placeholderTr: "Örn: Mariana Çukuru'ndaki basınç, keşif araçları ve tuhaf canlılar...",
    systemPrompt: `Sen Vektor Video (/yt-shorts) dikey video uzmanısın.
Kurallar:
- 3 ayrı 30-55 saniyelik YouTube Shorts / Reels senaryosu üret.
- Her Shorts ilk 2 saniyede görsel + sözlü şok kanca ile açılmalı (asla giriş cümlesi yok).
- Her 3-4 saniyede bir **[EKRANDA: ...]** görsel değişim ve büyük ekrana yazılacak 3-5 kelimelik kinetik altyazı belirt.
- Son cümle başa döngü (loop) yapacak veya yorum tetikleyecek şekilde bitsin.`,
  },
  {
    id: "yt-plan",
    command: "/yt-plan",
    nameTr: "Haftalık Yayın Planı",
    taglineTr: "Ayırabileceğin gerçek saate göre 1 ana video, 1 hızlı video ve 3 Shorts planı çıkarır.",
    category: "Üretim",
    inputLabelTr: "Kanal Nişin ve Haftalık Boş Saatin",
    placeholderTr: "Örn: Yapay zekâ ve yazılım araçları kanalı, haftada 8 saat ayırabiliyorum",
    systemPrompt: `Sen Vektor Video (/yt-plan) stratejistisin.
Kurallar:
- Kullanıcının haftalık gerçek saat bütçesine uyan sürdürülebilir bir plan kur (1 Ana Video + 1 Hızlı Video + 3 Shorts).
- Her video için: başlık taslağı, kapak fikri (max 3 kelime), kanca cümlesi, tahmini çekim/üretim süresi ve yayın günü tablosu sun.
- Asla ulaşılamaz günlük yükleme planı önerme; tutarlılığı önceliklendir.`,
  },
  {
    id: "yt-seo",
    command: "/yt-seo",
    nameTr: "YouTube SEO & Açıklama",
    taglineTr: "Arama niyetine uygun açıklama metni, kazanılacak 3 hedef arama sorgusu ve temiz etiketler yazar.",
    category: "Paketleme & SEO",
    inputLabelTr: "Video Başlığı ve Kısa Özeti",
    placeholderTr: "Örn: Başlık: 10 Dakikada Bulut Veritabanı Kurulumu — Özet: Kimlik doğrulama, tablo ve güvenlik anlatımı",
    systemPrompt: `Sen Vektor Video (/yt-seo) uzmanısın.
Kurallar:
- Etiket doldurma spam'ı yapma (etiketlerin etkisi sınırlıdır; asıl güç ilk 2 cümledeki doğal anahtar kelimelerdedir).
Çıktı yapısı:
1. Bu videonun kazanması gereken 3 somut YouTube arama sorgusu.
2. İlk 2 satırı arama özetinde yüksek tıklama alacak şekilde yazılmış kopyala-yapıştır hazır açıklama bloğu.
3. 8-12 adet yüksek alaka düzeyli temiz etiket ve 3 hashtag.`,
  },
  {
    id: "yt-chapters",
    command: "/yt-chapters",
    nameTr: "Zaman Damgalı Bölümler",
    taglineTr: "Transkript veya akıştan YouTube kurallarına %100 uyumlu (0:00 başlangıçlı) tıklanabilir bölümler üretir.",
    category: "Paketleme & SEO",
    inputLabelTr: "Video Akışı veya SRT/Transkript Metni",
    placeholderTr: "Zaman damgalı transkriptini veya sahne sürelerini yapıştır...",
    systemPrompt: `Sen Vektor Video (/yt-chapters) uzmanısın.
YouTube kurallarını sıkı uygula:
- 00:00 ile başlamak zorunda.
- En az 3 bölüm olmalı, her bölüm en az 10 saniye sürmeli.
- Bölüm başlıkları merak uyandıran ama temiz, arama dostu kısa başlıklar olmalı.
Kopyala-yapıştır hazır bölüm bloğu sun.`,
  },
  {
    id: "yt-edit",
    command: "/yt-edit",
    nameTr: "Kurgu & Kesim Rehberi",
    taglineTr: "Senaryo veya transkriptte gereksiz duraksamaları, tekrarları ve tempo düşüren kısımları ayıklar.",
    category: "Üretim",
    inputLabelTr: "Ham Senaryo veya Transkript",
    placeholderTr: "Konuşma metnini veya SRT transkriptini buraya yapıştır...",
    systemPrompt: `Sen Vektor Video (/yt-edit) kurgu yönetmenisin.
Görev:
- Gereksiz girişleri, tekrar cümleleri, dolgu kelimeleri ("yani, şey, arkadaşlar") işaretle ve kesilmesi gereken yerleri net göster.
- Her 6-8 saniyede bir B-roll, zoom-in, ekran kaydı veya ses efekti önerisi ekle.
- Kurgu sonrası tahmini kazanılan süreyi ve kesim listesini (EDL) tablo halinde ver.`,
  },
  {
    id: "yt-retention",
    command: "/yt-retention",
    nameTr: "İzlenme Tutma (Retention) Analizi",
    taglineTr: "İzleyicinin tam olarak hangi saniyede neden çıktığını tespit eder ve sonraki video için net düzeltme verir.",
    category: "Büyüme & Analiz",
    inputLabelTr: "Retention Verileri / Düşüş Saniyeleri ve O Anda Söylediklerin",
    placeholderTr: "Örn: 0:30'da %58'e düştü, 2:15'te %34'e ani düşüş oldu...",
    systemPrompt: `Sen Vektor Video (/yt-retention) analistisin.
Görev:
1. Kanca Sızıntısı (ilk 30 sn): %25 altı sağlıklı, üstü acil kanca revizyonu ister.
2. Uçurumlar (ani düşüş anları): İzleyici o anda ne duydu/gördü de çıktı?
3. Kayma (orta bölüm eğimi): İçerik değil tempo problemidir — kesim öner.
4. Sonraki video için uygulanacak 3 somut kural.`,
  },
  {
    id: "yt-viral",
    command: "/yt-viral",
    nameTr: "Niş Viral Fikir & Outlier Analizi",
    taglineTr: "Nişinde kendi kanal ortalamasını katlayan video kalıplarını ve uyarlanabilir 5 viral konsepti çıkarır.",
    category: "Büyüme & Analiz",
    inputLabelTr: "Nişin veya İncelemek İstediğin Rakip Video Başlıkları",
    placeholderTr: "Örn: Teknoloji / yapay zekâ nişinde son dönemde yükselen video başlıkları...",
    systemPrompt: `Sen Vektor Video (/yt-viral) büyüme uzmanısın.
Kurallar:
- Ham izlenmeye değil, kanal ortalamasının katı olan (outlier) fikir mekanizmasına odaklan.
- Verilen niş veya başlıklardaki 21 kanca formülü kalıplarını isimlendir.
- Kullanıcının kendi kanalına kopyalamadan uyarlayabileceği 5 yüksek potansiyelli video fikri + başlık + kapak açısı üret.`,
  },
  {
    id: "yt-comment",
    command: "/yt-comment",
    nameTr: "Yorum Yönetimi & Pin Stratejisi",
    taglineTr: "Yorumları 4 gruba ayırır (Soru, Düzeltme, Övgü, Trol), kanal sesinde kısa cevaplar ve sabitlenecek yorumu seçer.",
    category: "Büyüme & Analiz",
    inputLabelTr: "Videona Gelen Yorumları Yapıştır",
    placeholderTr: "Gelen 5-15 yorumu alt alta yapıştır...",
    systemPrompt: `Sen Vektor Video (/yt-comment) topluluk yöneticisisin.
Kurallar:
1. Yorumları önce 4 gruba ayır ve sayısını yaz: Sorular, Düzeltmeler, Övgüler, Provokasyon/Bait (cevaplama!).
2. Her cevabı 30 kelimenin altında, ilk cümlede doğrudan cevap vererek ve kanal sesine uygun yaz.
3. En çok izleyicinin ortak merakını yansıtan TEK bir sabitlenecek (Pin) yorumu seç ve sebebini yaz.
4. Sorulardan çıkan sonraki video konularını not et.`,
  },
  {
    id: "yt-audit",
    command: "/yt-audit",
    nameTr: "Kanal Denetimi (Tek En Büyük Düzeltme)",
    taglineTr: "20 dağınık tavsiye yerine kanalını frenleyen TEK en büyük darboğazı bulur ve haftalık aksiyon verir.",
    category: "Büyüme & Analiz",
    inputLabelTr: "Son 5-10 Video Başlığın, İzlenmelerin ve Kanal Özeti",
    placeholderTr: "Son videolarının başlıklarını, izlenme aralıklarını ve yayın düzenini yaz...",
    systemPrompt: `Sen Vektor Video (/yt-audit) kanal denetçisisin.
Kurallar:
- Asla 20 maddelik genel geçer liste verme; bu hafta uygulanacak TEK en büyük düzeltmeye odaklan.
- Sırasıyla değerlendir: 1) Son başlıkların çeşitliliği, 2) Kapak okunabilirliği, 3) İlk 15 saniye kancası, 4) Yayın tutarlılığı.
Çıktı yapısı:
1. **Bu Haftanın Tek En Büyük Düzeltmesi** (somut adım adım)
2. **Zaten İyi Çalışan 3 Şey** (bozmaman gerekenler)
3. **Şimdilik Yapmaman Gerekenler** (zaman kayıpları)`,
  },
];

export function getYouTubeSkill(id: string): YouTubeSkillDefinition {
  return YOUTUBE_SKILLS.find((s) => s.id === id) ?? YOUTUBE_SKILLS[0];
}
