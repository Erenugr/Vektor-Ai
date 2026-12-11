import type { CodexWorkspaceFile } from "@/lib/ai/codex-models";

const CONSOLE_BRIDGE_SCRIPT = `<script>
(function() {
  function serialize(arg) {
    if (arg === undefined) return "undefined";
    if (arg === null) return "null";
    if (typeof arg === "string") return arg;
    if (arg instanceof Error) return arg.name + ": " + arg.message;
    try {
      return JSON.stringify(arg, null, 2);
    } catch {
      return String(arg);
    }
  }
  function emit(level, args) {
    try {
      window.parent.postMessage({
        source: "vektor-codex-preview",
        level: level,
        message: Array.from(args).map(serialize).join(" "),
        timestamp: Date.now()
      }, "*");
    } catch {}
  }
  ["log", "info", "warn", "error"].forEach(function(level) {
    var orig = console[level];
    console[level] = function() {
      emit(level, arguments);
      if (orig) return orig.apply(console, arguments);
    };
  });
  window.addEventListener("error", function(event) {
    var loc = event.lineno ? " (satır " + event.lineno + ")" : "";
    emit("error", [(event.message || "Çalışma zamanı hatası") + loc]);
  });
  window.addEventListener("unhandledrejection", function(event) {
    var reason = event.reason && event.reason.message ? event.reason.message : String(event.reason);
    emit("error", ["Yakalanmamış Promise hatası: " + reason]);
  });
})();
</script>`;

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function escapeClosingScript(code: string): string {
  return code.replace(/<\/script>/gi, "<\\/script>");
}

/**
 * Bundles the workspace's HTML, CSS, JS (and optional JSX/TSX) files into a single
 * self-contained HTML string ready for sandboxed iframe `srcDoc` or downloadable export.
 */
export function buildPreviewHtml(
  files: CodexWorkspaceFile[],
  options?: { includeConsoleBridge?: boolean }
): { html: string; hasRenderableWebApp: boolean } {
  const includeBridge = options?.includeConsoleBridge ?? true;
  const bridge = includeBridge ? CONSOLE_BRIDGE_SCRIPT : "";

  const htmlFile =
    files.find((f) => f.path.toLowerCase() === "index.html") ??
    files.find((f) => f.path.toLowerCase().endsWith(".html"));

  const cssFiles = files.filter((f) => f.path.toLowerCase().endsWith(".css"));
  const jsFiles = files.filter(
    (f) =>
      f.path.toLowerCase().endsWith(".js") ||
      f.path.toLowerCase().endsWith(".mjs")
  );
  const reactFiles = files.filter(
    (f) =>
      f.path.toLowerCase().endsWith(".jsx") ||
      f.path.toLowerCase().endsWith(".tsx")
  );

  // Case A: Standard HTML + CSS + JS web app (most common & fastest live preview)
  if (htmlFile) {
    let doc = htmlFile.content;

    // Replace local <link rel="stylesheet" href="..."> with inline <style>
    const injectedCss = new Set<string>();
    for (const css of cssFiles) {
      const base = css.path.split("/").pop() ?? css.path;
      const pattern = new RegExp(
        `<link[^>]+href=["'](?:\\.?\\/)?(?:${escapeRegExp(css.path)}|${escapeRegExp(base)})["'][^>]*>`,
        "gi"
      );
      if (pattern.test(doc)) {
        doc = doc.replace(
          pattern,
          `<style data-file="${css.path}">\n${css.content}\n</style>`
        );
        injectedCss.add(css.path);
      }
    }

    const remainingCss = cssFiles
      .filter((c) => !injectedCss.has(c.path))
      .map((c) => `<style data-file="${c.path}">\n${c.content}\n</style>`)
      .join("\n");

    // Replace local <script src="..."></script> with inline <script>
    const injectedJs = new Set<string>();
    for (const js of jsFiles) {
      const base = js.path.split("/").pop() ?? js.path;
      const pattern = new RegExp(
        `<script[^>]+src=["'](?:\\.?\\/)?(?:${escapeRegExp(js.path)}|${escapeRegExp(base)})["'][^>]*>\\s*<\\/script>`,
        "gi"
      );
      if (pattern.test(doc)) {
        doc = doc.replace(
          pattern,
          `<script data-file="${js.path}">\n${escapeClosingScript(js.content)}\n</script>`
        );
        injectedJs.add(js.path);
      }
    }

    const remainingJs = jsFiles
      .filter((j) => !injectedJs.has(j.path))
      .map(
        (j) =>
          `<script data-file="${j.path}">\n${escapeClosingScript(j.content)}\n</script>`
      )
      .join("\n");

    // Inject bridge + remaining CSS into <head>
    const headPayload = [bridge, remainingCss].filter(Boolean).join("\n");
    if (/<\/head>/i.test(doc)) {
      doc = doc.replace(/<\/head>/i, `${headPayload}\n</head>`);
    } else if (/<html[^>]*>/i.test(doc)) {
      doc = doc.replace(/<html[^>]*>/i, (m) => `${m}\n<head>${headPayload}</head>`);
    } else {
      doc = `<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" />${headPayload}</head><body>${doc}</body></html>`;
    }

    // Inject remaining JS before </body>
    if (remainingJs) {
      if (/<\/body>/i.test(doc)) {
        doc = doc.replace(/<\/body>/i, `${remainingJs}\n</body>`);
      } else {
        doc = `${doc}\n${remainingJs}`;
      }
    }

    return { html: doc, hasRenderableWebApp: true };
  }

  // Case B: React JSX/TSX component without index.html -> run with React 18 + Babel standalone
  if (reactFiles.length > 0) {
    const cssBlock = cssFiles
      .map((c) => `<style data-file="${c.path}">\n${c.content}\n</style>`)
      .join("\n");

    const combinedCode = reactFiles
      .map((f) =>
        f.content
          .replace(/import\s+[\s\S]*?from\s+["'][^"']+["'];?/g, "")
          .replace(/export\s+default\s+/g, "const __VektorDefaultExport__ = ")
          .replace(/export\s+/g, "")
      )
      .join("\n\n");

    const html = `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Vektor Codex — React Önizleme</title>
  ${bridge}
  <script src="https://cdn.tailwindcss.com"></script>
  <script crossorigin src="https://unpkg.com/react@18/umd/react.development.js"></script>
  <script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.development.js"></script>
  <script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
  <style>
    body { margin: 0; background: #090d16; color: #f8fafc; font-family: system-ui, sans-serif; }
  </style>
  ${cssBlock}
</head>
<body>
  <div id="root"></div>
  <script type="text/babel" data-presets="react,typescript">
    const { useState, useEffect, useMemo, useCallback, useRef, Fragment } = React;
    ${escapeClosingScript(combinedCode)}
    const RootComponent =
      typeof __VektorDefaultExport__ !== "undefined"
        ? __VektorDefaultExport__
        : typeof App !== "undefined"
          ? App
          : null;
    if (RootComponent) {
      ReactDOM.createRoot(document.getElementById("root")).render(React.createElement(RootComponent));
    } else {
      console.warn("Önizlenecek varsayılan React bileşeni bulunamadı.");
    }
  </script>
</body>
</html>`;

    return { html, hasRenderableWebApp: true };
  }

  // Case C: Non-HTML code (e.g. Python, SQL, Node/TS script) -> informational preview card
  const firstFile = files[0];
  const fallbackHtml = `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  ${bridge}
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 24px;
      background: #090d16;
      color: #e2e8f0;
      font-family: system-ui, -apple-system, sans-serif;
    }
    .box {
      max-width: 460px;
      text-align: center;
      background: #10182b;
      border: 1px solid #1e2d4d;
      border-radius: 18px;
      padding: 28px;
    }
    h2 { margin: 0 0 8px; font-size: 18px; color: #f8fafc; }
    p { margin: 0; font-size: 13px; line-height: 1.6; color: #94a3b8; }
    code { color: #38bdf8; background: #0b1222; padding: 2px 6px; border-radius: 6px; }
  </style>
</head>
<body>
  <div class="box">
    <h2>Tarayıcı Dışı Kod Projesi</h2>
    <p>
      Şu anki dosyalar (<code>${firstFile?.path ?? "kod"}</code>) sunucu/komut satırı kodu içeriyor.
      Kod editöründen kopyalayabilir veya indirip çalıştırabilir; canlı görsel önizleme için
      web arayüzü (HTML/CSS/JS) isteyebilirsin.
    </p>
  </div>
</body>
</html>`;

  return { html: fallbackHtml, hasRenderableWebApp: false };
}
