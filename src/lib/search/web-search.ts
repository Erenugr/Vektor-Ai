export type WebSearchMode = "auto" | "on" | "off";

export interface WebSearchSource {
  title: string;
  url: string;
  snippet: string;
  sourceType: "web" | "news" | "wiki" | "page";
  publishedAt?: string;
}

export interface WebSearchResult {
  triggered: boolean;
  query: string;
  fetchedAtIstanbul: string;
  instantFacts: string[];
  sources: WebSearchSource[];
  elapsedMs: number;
}

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const GREETING_ONLY_RE =
  /^(selam|merhaba|slm|mrb|hey|hi|hello|günaydın|iyi akşamlar|iyi geceler|nasılsın|naber|teşekkürler|teşekkür ederim|sağ ol|sağol|tamam|ok|eyvallah)[!?. ]*$/i;

const AUTO_SEARCH_KEYWORDS_RE =
  /\b(bugün|bugun|güncel|guncel|son dakika|haber|haberler|şimdi|simdi|anlık|anlik|yarın|yarin|dün|dun|bu hafta|bu ay|bu yıl|bu yil|en son|yeni çıkan|yeni cikan|kaç oldu|kac oldu|ne kadar|ne oldu|dolar|euro|sterlin|altın|altin|gram altın|çeyrek|bitcoin|btc|ethereum|eth|solana|kripto|borsa|bist|hisse|döviz|doviz|kuru|faiz|enflasyon|asgari ücret|hava durumu|hava nasıl|hava nasil|sıcaklık|sicaklik|yağmur|yagmur|derece|maç|mac|skor|puan durumu|fikstür|süper lig|super lig|şampiyonlar ligi|galatasaray|fenerbahçe|fenerbahce|beşiktaş|besiktas|trabzonspor|milli takım|nba|formula 1|f1|internette|webde|web'de|araştır|arastir|google|kimdir|ne zaman|fiyatı|fiyati|fiyatları|fiyatlari|seçim|secim|deprem|sonuçları|sonuclari|2025|2026|2027|latest|today|current|price|news|weather|score|search)\b/i;

const URL_RE = /https?:\/\/[^\s<>()"']+/gi;

const FINANCE_RE =
  /\b(dolar|usd|euro|eur|sterlin|gbp|döviz|doviz|kur|kuru|tl|try|altın|altin|gram)\b/i;

const CRYPTO_RE =
  /\b(bitcoin|btc|ethereum|eth|solana|sol|bnb|xrp|ripple|dogecoin|doge|kripto|crypto)\b/i;

const WEATHER_RE =
  /\b(hava durumu|hava nasıl|hava nasil|sıcaklık|sicaklik|yağmur|yagmur|kar yağacak|derece|weather|forecast)\b/i;

const CODE_ONLY_RE =
  /```[\s\S]*```|^\s*(function|const|let|var|class|import|export|def|select|create table|<html|<div)\b/i;

export function shouldAutoSearchWeb(query: string): boolean {
  const cleaned = query.trim();
  if (cleaned.length < 4) return false;
  if (GREETING_ONLY_RE.test(cleaned)) return false;

  // Explicit URL in prompt -> always read/search
  if (URL_RE.test(cleaned)) {
    URL_RE.lastIndex = 0;
    return true;
  }
  URL_RE.lastIndex = 0;

  // Pure code paste without explicit search keywords -> keep chat fast
  if (CODE_ONLY_RE.test(cleaned) && !AUTO_SEARCH_KEYWORDS_RE.test(cleaned)) {
    return false;
  }

  return AUTO_SEARCH_KEYWORDS_RE.test(cleaned);
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isSafePublicUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "0.0.0.0" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host === "[::1]" ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function parseRssItems(
  xml: string,
  sourceType: "web" | "news",
  limit: number
): WebSearchSource[] {
  const results: WebSearchSource[] = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;

  while ((match = itemRegex.exec(xml)) !== null && results.length < limit) {
    const block = match[1];
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
    const descMatch = block.match(/<description>([\s\S]*?)<\/description>/i);
    const pubDateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);

    const title = titleMatch ? decodeXmlEntities(titleMatch[1]) : "";
    const url = linkMatch ? decodeXmlEntities(linkMatch[1]) : "";
    const snippet = descMatch ? decodeXmlEntities(descMatch[1]) : "";
    const publishedAt = pubDateMatch
      ? decodeXmlEntities(pubDateMatch[1])
      : undefined;

    if (title && url && isSafePublicUrl(url)) {
      results.push({
        title: title.slice(0, 180),
        url,
        snippet: snippet.slice(0, 360),
        sourceType,
        publishedAt,
      });
    }
  }

  return results;
}

async function searchTavily(query: string): Promise<WebSearchSource[]> {
  const apiKey = process.env.TAVILY_API_KEY?.trim();
  if (!apiKey) return [];

  try {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: apiKey,
        query,
        search_depth: "basic",
        max_results: 6,
      }),
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      results?: Array<{ title?: string; url?: string; content?: string }>;
    };
    return (data.results ?? [])
      .filter((r) => r.title && r.url && isSafePublicUrl(r.url))
      .map((r) => ({
        title: String(r.title).slice(0, 180),
        url: String(r.url),
        snippet: String(r.content ?? "").slice(0, 600),
        sourceType: "web" as const,
      }));
  } catch {
    return [];
  }
}

async function searchBingRss(query: string): Promise<WebSearchSource[]> {
  try {
    const url = `https://www.bing.com/search?format=rss&mkt=tr-TR&q=${encodeURIComponent(
      query
    )}`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        "Accept-Language": "tr-TR,tr;q=0.9,en-US;q=0.8",
      },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return [];
    const xml = await res.text();
    return parseRssItems(xml, "web", 7);
  } catch {
    return [];
  }
}

async function searchGoogleNewsRss(query: string): Promise<WebSearchSource[]> {
  try {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(
      query
    )}&hl=tr&gl=TR&ceid=TR:tr`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        "Accept-Language": "tr-TR,tr;q=0.9,en;q=0.8",
      },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return [];
    const xml = await res.text();
    return parseRssItems(xml, "news", 4);
  } catch {
    return [];
  }
}

async function searchWikipediaTr(query: string): Promise<WebSearchSource[]> {
  try {
    const url = `https://tr.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query
    )}&utf8=&format=json&srlimit=2`;
    const res = await fetch(url, {
      headers: { "User-Agent": "VektorAI-Search/1.0" },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      query?: { search?: Array<{ title?: string; snippet?: string }> };
    };
    return (json.query?.search ?? [])
      .filter((item) => item.title)
      .map((item) => {
        const title = String(item.title);
        return {
          title: `${title} — Vikipedi`,
          url: `https://tr.wikipedia.org/wiki/${encodeURIComponent(
            title.replace(/ /g, "_")
          )}`,
          snippet: decodeXmlEntities(String(item.snippet ?? "")),
          sourceType: "wiki" as const,
        };
      });
  } catch {
    return [];
  }
}

async function fetchLiveExchangeRates(): Promise<string | null> {
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD", {
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      time_last_update_utc?: string;
      rates?: Record<string, number>;
    };
    const rates = data.rates;
    if (!rates?.TRY || !rates?.EUR || !rates?.GBP) return null;

    const usdTry = rates.TRY;
    const eurTry = rates.TRY / rates.EUR;
    const gbpTry = rates.TRY / rates.GBP;

    return `Canlı Döviz Kurları (Open Exchange Rates · ${data.time_last_update_utc ?? "güncel"}): 1 USD = ${usdTry.toFixed(2)} TRY | 1 EUR = ${eurTry.toFixed(2)} TRY | 1 GBP = ${gbpTry.toFixed(2)} TRY | 1 EUR = ${(1 / rates.EUR).toFixed(4)} USD`;
  } catch {
    return null;
  }
}

async function fetchLiveCryptoPrices(): Promise<string | null> {
  try {
    const res = await fetch(
      "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana,binancecoin,ripple&vs_currencies=usd,try&include_24hr_change=true",
      { signal: AbortSignal.timeout(2500) }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as Record<
      string,
      { usd?: number; try?: number; usd_24h_change?: number }
    >;

    const formatCoin = (id: string, symbol: string) => {
      const c = data[id];
      if (!c?.usd) return null;
      const chg =
        typeof c.usd_24h_change === "number"
          ? ` (${c.usd_24h_change >= 0 ? "+" : ""}${c.usd_24h_change.toFixed(2)}%)`
          : "";
      const tryPart = c.try
        ? ` / ${Math.round(c.try).toLocaleString("tr-TR")} TRY`
        : "";
      return `${symbol}: $${c.usd.toLocaleString("en-US")}${tryPart}${chg}`;
    };

    const parts = [
      formatCoin("bitcoin", "BTC"),
      formatCoin("ethereum", "ETH"),
      formatCoin("solana", "SOL"),
      formatCoin("binancecoin", "BNB"),
      formatCoin("ripple", "XRP"),
    ].filter(Boolean);

    if (parts.length === 0) return null;
    return `Canlı Kripto Fiyatları (CoinGecko): ${parts.join(" | ")}`;
  } catch {
    return null;
  }
}

const WEATHER_CODE_TR: Record<number, string> = {
  0: "Açık / Güneşli",
  1: "Az bulutlu",
  2: "Parçalı bulutlu",
  3: "Çok bulutlu / Kapalı",
  45: "Sisli",
  48: "Kırağılı sis",
  51: "Hafif çiseleyen yağmur",
  53: "Orta şiddette çiseleyen yağmur",
  55: "Yoğun çiseleyen yağmur",
  61: "Hafif yağmurlu",
  63: "Orta şiddette yağmurlu",
  65: "Şiddetli yağmurlu",
  71: "Hafif kar yağışlı",
  73: "Orta şiddette kar yağışlı",
  75: "Yoğun kar yağışlı",
  80: "Hafif sağanak yağış",
  81: "Sağanak yağış",
  82: "Şiddetli sağanak yağış",
  95: "Gök gürültülü sağanak",
};

function extractCityForWeather(query: string): string {
  // 1. Check for Turkish locative suffix right before weather keywords (e.g. "İstanbul'da hava durumu", "Ankarada hava nasıl")
  const beforeWeather = query.match(
    /([A-Za-zÇĞİÖŞÜçğıöşü]+)(?:['’]?(?:da|de|ta|te|nda|nde))?\s+(?:hava\s+durumu|hava\s+nasıl|hava\s+nasil|sıcaklık|sicaklik|yağmur|yagmur|derece|weather)/i
  );
  if (beforeWeather?.[1]) {
    const word = beforeWeather[1].trim();
    if (
      !/^(bugün|bugun|yarın|yarin|şu|su|an|ayrıca|ayrica|ve|ile|için|icin|kaç|kac)$/i.test(
        word
      )
    ) {
      return word;
    }
  }

  // 2. Known major Turkish & global cities anywhere in the query
  const knownCity = query.match(
    /\b(istanbul|ankara|izmir|bursa|antalya|adana|konya|gaziantep|mersin|kayseri|eskişehir|eskisehir|trabzon|samsun|diyarbakır|diyarbakir|erzurum|kocaeli|sakarya|muğla|mugla|bodrum|denizli|manisa|balıkesir|balikesir|tekirdağ|tekirdag|edirne|malatya|van|hatay|kahramanmaraş|şanlıurfa|sanliurfa|london|londra|paris|berlin|new york|tokyo|dubai|roma|amsterdam)\b/i
  );
  if (knownCity?.[1]) {
    return knownCity[1];
  }

  const cleaned = query
    .replace(
      /\b(bugün|bugun|yarın|yarin|şu an|su an|hava durumu|hava nasıl|hava nasil|sıcaklık|sicaklik|kaç derece|kac derece|yağmur var mı|yağmur|weather|forecast|nedir|nasıl|nasil|acaba)\b/gi,
      " "
    )
    .replace(/['’](da|de|ta|te|nda|nde)\b/gi, "")
    .replace(/[?!.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const candidate = cleaned.split(" ").filter((w) => w.length >= 2)[0];
  return candidate || "İstanbul";
}

async function fetchLiveWeather(query: string): Promise<string | null> {
  try {
    const city = extractCityForWeather(query);
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
        city
      )}&count=1&language=tr&format=json`,
      { signal: AbortSignal.timeout(2500) }
    );
    if (!geoRes.ok) return null;
    const geo = (await geoRes.json()) as {
      results?: Array<{
        name: string;
        country?: string;
        latitude: number;
        longitude: number;
      }>;
    };
    const loc = geo.results?.[0];
    if (!loc) return null;

    const wRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min,weather_code&timezone=auto&forecast_days=3`,
      { signal: AbortSignal.timeout(2500) }
    );
    if (!wRes.ok) return null;
    const w = (await wRes.json()) as {
      current?: {
        temperature_2m?: number;
        apparent_temperature?: number;
        relative_humidity_2m?: number;
        wind_speed_10m?: number;
        weather_code?: number;
      };
      daily?: {
        time?: string[];
        temperature_2m_max?: number[];
        temperature_2m_min?: number[];
        weather_code?: number[];
      };
    };

    const cur = w.current;
    if (!cur || typeof cur.temperature_2m !== "number") return null;

    const cond = WEATHER_CODE_TR[cur.weather_code ?? 0] ?? "Değişken";
    let forecastText = "";
    if (w.daily?.time && w.daily.temperature_2m_max && w.daily.temperature_2m_min) {
      const days = w.daily.time
        .slice(0, 3)
        .map((day, idx) => {
          const min = w.daily?.temperature_2m_min?.[idx];
          const max = w.daily?.temperature_2m_max?.[idx];
          const dCond =
            WEATHER_CODE_TR[w.daily?.weather_code?.[idx] ?? 0] ?? "";
          return `${day}: ${min}°C / ${max}°C (${dCond})`;
        })
        .join(" | ");
      forecastText = ` | 3 Günlük Tahmin: ${days}`;
    }

    return `Canlı Hava Durumu — ${loc.name}${loc.country ? `, ${loc.country}` : ""}: ${cur.temperature_2m}°C (Hissedilen: ${cur.apparent_temperature}°C), Durum: ${cond}, Nem: %${cur.relative_humidity_2m}, Rüzgar: ${cur.wind_speed_10m} km/s${forecastText}`;
  } catch {
    return null;
  }
}

async function fetchCleanPageExcerpt(
  url: string,
  maxChars = 1400
): Promise<string | null> {
  if (!isSafePublicUrl(url)) return null;
  // Skip Google News redirect wrappers or binary files
  if (
    url.includes("news.google.com/rss/articles/") ||
    /\.(pdf|zip|png|jpg|jpeg|webp|mp4|mp3)$/i.test(url)
  ) {
    return null;
  }

  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "tr-TR,tr;q=0.9,en;q=0.8",
      },
      signal: AbortSignal.timeout(2200),
    });
    if (!res.ok) return null;
    const ct = (res.headers.get("content-type") ?? "").toLowerCase();
    if (!ct.includes("text/html") && !ct.includes("text/plain")) return null;

    const html = (await res.text()).slice(0, 120_000);
    const cleaned = html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
      .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
      .replace(/<footer[\s\S]*?<\/footer>/gi, " ")
      .replace(/<header[\s\S]*?<\/header>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/\s+/g, " ")
      .trim();

    if (cleaned.length < 120) return null;
    return cleaned.slice(0, maxChars);
  } catch {
    return null;
  }
}

export function getIstanbulDateTimeString(): string {
  try {
    return new Intl.DateTimeFormat("tr-TR", {
      timeZone: "Europe/Istanbul",
      dateStyle: "full",
      timeStyle: "short",
    }).format(new Date());
  } catch {
    return new Date().toISOString();
  }
}

/**
 * Executes a fast parallel multi-source live internet research pass.
 */
export async function runLiveWebSearch(
  rawQuery: string,
  mode: WebSearchMode = "auto"
): Promise<WebSearchResult> {
  const startedAt = Date.now();
  const fetchedAtIstanbul = getIstanbulDateTimeString();
  const query = rawQuery.trim().slice(0, 320);

  if (mode === "off" || !query) {
    return {
      triggered: false,
      query,
      fetchedAtIstanbul,
      instantFacts: [],
      sources: [],
      elapsedMs: 0,
    };
  }

  if (mode === "auto" && !shouldAutoSearchWeb(query)) {
    return {
      triggered: false,
      query,
      fetchedAtIstanbul,
      instantFacts: [],
      sources: [],
      elapsedMs: 0,
    };
  }

  const directUrls = Array.from(query.matchAll(URL_RE))
    .map((m) => m[0])
    .filter(isSafePublicUrl)
    .slice(0, 2);

  const searchQuery = query.replace(URL_RE, "").trim() || query;

  const [
    tavilyResults,
    bingResults,
    newsResults,
    wikiResults,
    exchangeFact,
    cryptoFact,
    weatherFact,
    directPageResults,
  ] = await Promise.all([
    searchTavily(searchQuery),
    searchBingRss(searchQuery),
    searchGoogleNewsRss(searchQuery),
    searchWikipediaTr(searchQuery),
    FINANCE_RE.test(query) ? fetchLiveExchangeRates() : Promise.resolve(null),
    CRYPTO_RE.test(query) ? fetchLiveCryptoPrices() : Promise.resolve(null),
    WEATHER_RE.test(query) ? fetchLiveWeather(query) : Promise.resolve(null),
    Promise.all(
      directUrls.map(async (u) => {
        const excerpt = await fetchCleanPageExcerpt(u, 2600);
        if (!excerpt) return null;
        return {
          title: `Bağlantı İçeriği: ${new URL(u).hostname}`,
          url: u,
          snippet: excerpt,
          sourceType: "page" as const,
        };
      })
    ),
  ]);

  const instantFacts = [exchangeFact, cryptoFact, weatherFact].filter(
    (x): x is string => Boolean(x)
  );

  // Deduplicate and merge sources cleanly
  const seenUrls = new Set<string>();
  const mergedSources: WebSearchSource[] = [];
  const pushUnique = (items: Array<WebSearchSource | null>) => {
    for (const item of items) {
      if (!item) continue;
      const key = item.url.replace(/\/+$/, "").toLowerCase();
      if (seenUrls.has(key)) continue;
      seenUrls.add(key);
      mergedSources.push(item);
    }
  };

  pushUnique(directPageResults);
  pushUnique(tavilyResults);
  pushUnique(bingResults);
  pushUnique(newsResults);
  pushUnique(wikiResults);

  // Enrich top 2 web results with live page excerpts (if Tavily didn't already give deep snippets)
  const webToEnrich = mergedSources
    .filter((s) => s.sourceType === "web" && s.snippet.length < 400)
    .slice(0, 2);

  if (webToEnrich.length > 0 && Date.now() - startedAt < 2500) {
    const excerpts = await Promise.all(
      webToEnrich.map((s) => fetchCleanPageExcerpt(s.url, 1100))
    );
    excerpts.forEach((excerpt, idx) => {
      if (excerpt && webToEnrich[idx]) {
        webToEnrich[idx].snippet = `${webToEnrich[idx].snippet}\nSayfa Özeti: ${excerpt}`;
      }
    });
  }

  return {
    triggered: true,
    query: searchQuery,
    fetchedAtIstanbul,
    instantFacts,
    sources: mergedSources.slice(0, 8),
    elapsedMs: Date.now() - startedAt,
  };
}

export function formatWebSearchSystemAddendum(result: WebSearchResult): string {
  const lines: string[] = [
    `\n\n--- CANLI İNTERNET ARAŞTIRMASI (Vektor Web) ---`,
    `Güncel Tarih ve Saat (Türkiye): ${result.fetchedAtIstanbul}`,
  ];

  if (result.instantFacts.length > 0) {
    lines.push("ANLIK DOĞRULANMIŞ CANLI VERİLER:");
    for (const fact of result.instantFacts) {
      lines.push(`- ${fact}`);
    }
  }

  if (result.sources.length > 0) {
    lines.push("WEB VE HABER KAYNAKLARI:");
    result.sources.forEach((src, i) => {
      const dateTag = src.publishedAt ? ` (${src.publishedAt})` : "";
      lines.push(
        `[${i + 1}] ${src.title}${dateTag}\nURL: ${src.url}\nÖzet: ${src.snippet}`
      );
    });
  }

  lines.push(
    `WEB ARAMA YANIT KURALLARI:
- Yukarıdaki canlı verileri ve web kaynaklarını temel alarak ChatGPT gibi doğrudan, net ve güncel cevap ver.
- "İnternete erişimim yok" veya "Güncel bilgiye ulaşamıyorum" DEME; yukarıdaki canlı sonuçları sentezleyip kullan.
- Kullanılan gerçek kaynakları yanıtın sonunda kısa bir "**Kaynaklar**" başlığı altında tıklanabilir Markdown linkleri ([Başlık](URL)) olarak ekle (uydurma URL yazma).`
  );

  return lines.join("\n");
}
