import type { CodexWorkspaceFile } from "@/lib/ai/codex-models";

export function detectLanguageFromPath(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith(".html") || lower.endsWith(".htm")) return "html";
  if (lower.endsWith(".css")) return "css";
  if (lower.endsWith(".scss") || lower.endsWith(".sass")) return "scss";
  if (lower.endsWith(".tsx")) return "tsx";
  if (lower.endsWith(".ts")) return "typescript";
  if (lower.endsWith(".jsx")) return "jsx";
  if (lower.endsWith(".js") || lower.endsWith(".mjs") || lower.endsWith(".cjs"))
    return "javascript";
  if (lower.endsWith(".json")) return "json";
  if (lower.endsWith(".py")) return "python";
  if (lower.endsWith(".sql")) return "sql";
  if (lower.endsWith(".md")) return "markdown";
  if (lower.endsWith(".svg")) return "xml";
  if (lower.endsWith(".sh") || lower.endsWith(".bash")) return "bash";
  return "plaintext";
}

export function sanitizeFilePath(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/\.\.+/g, "");
  return cleaned || "index.html";
}

export interface ParsedCodexStream {
  summary: string;
  files: CodexWorkspaceFile[];
  activeStreamingFile: string | null;
}

/**
 * Parses streaming or completed output from Vektor Codex.
 * Primary format:
 *   <vektor_summary>...</vektor_summary>
 *   <vektor_file path="index.html">...</vektor_file>
 * Fallback format:
 *   Standard Markdown fenced code blocks (```html, ```css, ```js, etc.)
 */
export function parseCodexOutput(
  rawText: string,
  isStreaming = false
): ParsedCodexStream {
  const text = rawText ?? "";
  let summary = "";
  let activeStreamingFile: string | null = null;
  const fileMap = new Map<string, CodexWorkspaceFile>();

  // 1. Extract <vektor_summary>
  const summaryComplete = text.match(
    /<vektor_summary>([\s\S]*?)<\/vektor_summary>/i
  );
  if (summaryComplete) {
    summary = summaryComplete[1].trim();
  } else {
    const summaryOpen = text.match(/<vektor_summary>([\s\S]*)$/i);
    if (summaryOpen) {
      summary = summaryOpen[1].trim();
    }
  }

  // 2. Extract completed <vektor_file path="...">...</vektor_file> blocks
  const completeFileRegex =
    /<vektor_file\s+[^>]*path=["']([^"']+)["'][^>]*>([\s\S]*?)<\/vektor_file>/gi;
  let match: RegExpExecArray | null;
  while ((match = completeFileRegex.exec(text)) !== null) {
    const path = sanitizeFilePath(match[1]);
    const content = stripOuterNewlines(match[2]);
    fileMap.set(path, {
      path,
      content,
      language: detectLanguageFromPath(path),
    });
  }

  // 3. Extract currently streaming (unclosed) <vektor_file path="..."> block
  const lastOpenIdx = text.search(
    /<vektor_file\s+[^>]*path=["'][^"']+["'][^>]*>(?![\s\S]*<\/vektor_file>)/i
  );
  if (lastOpenIdx !== -1) {
    const tail = text.slice(lastOpenIdx);
    const openMatch = tail.match(
      /^<vektor_file\s+[^>]*path=["']([^"']+)["'][^>]*>([\s\S]*)$/i
    );
    if (openMatch) {
      const path = sanitizeFilePath(openMatch[1]);
      const content = openMatch[2].replace(/^\r?\n/, "");
      activeStreamingFile = path;
      fileMap.set(path, {
        path,
        content,
        language: detectLanguageFromPath(path),
      });
    }
  }

  // 4. Fallback: if no <vektor_file> tags found (and finished or fenced blocks exist), parse markdown code fences
  if (fileMap.size === 0 && !/<vektor_file/i.test(text)) {
    const fenceRegex = /```([a-zA-Z0-9_.-]+)?(?:[^\n]*)\n([\s\S]*?)```/g;
    let fenceMatch: RegExpExecArray | null;
    let fallbackIndex = 1;
    while ((fenceMatch = fenceRegex.exec(text)) !== null) {
      const lang = (fenceMatch[1] || "").toLowerCase().trim();
      const content = stripOuterNewlines(fenceMatch[2]);
      if (!content.trim()) continue;

      let path = `snippet-${fallbackIndex}.txt`;
      if (lang === "html" || lang === "htm") {
        path = fileMap.has("index.html") ? `page-${fallbackIndex}.html` : "index.html";
      } else if (lang === "css") {
        path = fileMap.has("styles.css") ? `styles-${fallbackIndex}.css` : "styles.css";
      } else if (lang === "js" || lang === "javascript") {
        path = fileMap.has("app.js") ? `script-${fallbackIndex}.js` : "app.js";
      } else if (lang === "tsx" || lang === "jsx") {
        path = fileMap.has("App.tsx") ? `Component${fallbackIndex}.${lang}` : `App.${lang}`;
      } else if (lang === "ts" || lang === "typescript") {
        path = fileMap.has("main.ts") ? `module-${fallbackIndex}.ts` : "main.ts";
      } else if (lang === "py" || lang === "python") {
        path = fileMap.has("main.py") ? `script-${fallbackIndex}.py` : "main.py";
      } else if (lang === "json") {
        path = fileMap.has("data.json") ? `data-${fallbackIndex}.json` : "data.json";
      } else if (lang === "sql") {
        path = fileMap.has("schema.sql") ? `query-${fallbackIndex}.sql` : "schema.sql";
      }

      fallbackIndex += 1;
      fileMap.set(path, {
        path,
        content,
        language: detectLanguageFromPath(path),
      });
    }

    if (!summary && !isStreaming) {
      const withoutFences = text.replace(/```[\s\S]*?```/g, "").trim();
      summary = withoutFences.slice(0, 600);
    }
  }

  // Fallback summary if model only returned prose before any tags
  if (!summary && text.trim()) {
    const beforeTag = text.split(/<vektor_file/i)[0] ?? "";
    const cleaned = beforeTag
      .replace(/<\/?vektor_summary>/gi, "")
      .replace(/```[\s\S]*?```/g, "")
      .trim();
    if (cleaned) {
      summary = cleaned.slice(0, 600);
    }
  }

  return {
    summary,
    files: Array.from(fileMap.values()),
    activeStreamingFile,
  };
}

function stripOuterNewlines(str: string): string {
  return str.replace(/^\r?\n/, "").replace(/\r?\n$/, "");
}

/**
 * Merges newly generated/updated files into the existing workspace file list,
 * preserving unmodified files unless a brand-new standalone index.html replaces all defaults.
 */
export function mergeCodexFiles(
  existing: CodexWorkspaceFile[],
  incoming: CodexWorkspaceFile[]
): CodexWorkspaceFile[] {
  if (incoming.length === 0) return existing;

  const map = new Map<string, CodexWorkspaceFile>();
  for (const file of existing) {
    map.set(file.path, file);
  }
  for (const file of incoming) {
    map.set(file.path, {
      ...file,
      language: detectLanguageFromPath(file.path),
    });
  }

  // Sort predictably: index.html first, then styles.css, then app.js/App.tsx, then alphabetical
  const priority = (p: string): number => {
    const l = p.toLowerCase();
    if (l === "index.html") return 0;
    if (l === "styles.css" || l === "style.css") return 1;
    if (l === "app.js" || l === "script.js" || l === "app.tsx" || l === "app.jsx")
      return 2;
    return 10;
  };

  return Array.from(map.values()).sort((a, b) => {
    const diff = priority(a.path) - priority(b.path);
    if (diff !== 0) return diff;
    return a.path.localeCompare(b.path);
  });
}
