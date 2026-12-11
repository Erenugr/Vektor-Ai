"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowClockwise,
  ArrowSquareOut,
  ArrowsInSimple,
  ArrowsOutSimple,
  Broom,
  CaretDown,
  CaretUp,
  Desktop,
  DeviceMobile,
  DeviceTablet,
  Sparkle,
  TerminalWindow,
  WarningCircle,
} from "@phosphor-icons/react";
import type { CodexWorkspaceFile } from "@/lib/ai/codex-models";
import { buildPreviewHtml } from "@/lib/codex/preview-bundler";
import { cn } from "@/lib/utils";

export interface PreviewConsoleEntry {
  id: string;
  level: "log" | "info" | "warn" | "error";
  message: string;
  timestamp: number;
}

type ViewportMode = "desktop" | "tablet" | "mobile";

interface LivePreviewPaneProps {
  files: CodexWorkspaceFile[];
  isGenerating: boolean;
  onAutoFixErrors: (errors: string[]) => void;
}

export function LivePreviewPane({
  files,
  isGenerating,
  onAutoFixErrors,
}: LivePreviewPaneProps) {
  const [viewport, setViewport] = useState<ViewportMode>("desktop");
  const [reloadNonce, setReloadNonce] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [logs, setLogs] = useState<PreviewConsoleEntry[]>([]);
  const [debouncedFiles, setDebouncedFiles] = useState<CodexWorkspaceFile[]>(files);

  // Debounce live edits so iframe does not flicker on every keystroke or token
  useEffect(() => {
    const delay = isGenerating ? 700 : 280;
    const timer = window.setTimeout(() => {
      setDebouncedFiles(files);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [files, isGenerating]);

  const { html: srcDoc, hasRenderableWebApp } = useMemo(
    () => buildPreviewHtml(debouncedFiles, { includeConsoleBridge: true }),
    [debouncedFiles]
  );

  // Listen for runtime console/error events posted by the sandboxed iframe
  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      const data = event.data as {
        source?: string;
        level?: string;
        message?: string;
        timestamp?: number;
      } | null;
      if (!data || data.source !== "vektor-codex-preview") return;

      const level: PreviewConsoleEntry["level"] =
        data.level === "error" ||
        data.level === "warn" ||
        data.level === "info"
          ? data.level
          : "log";

      const entry: PreviewConsoleEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        level,
        message: String(data.message ?? ""),
        timestamp: data.timestamp ?? Date.now(),
      };

      setLogs((prev) => [...prev.slice(-79), entry]);
      if (level === "error") {
        setConsoleOpen(true);
      }
    }

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  // Allow Escape key to exit fullscreen preview
  useEffect(() => {
    if (!fullscreen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setFullscreen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [fullscreen]);

  const errorEntries = useMemo(
    () => logs.filter((l) => l.level === "error"),
    [logs]
  );

  function handleReload() {
    setLogs([]);
    setReloadNonce((n) => n + 1);
  }

  function handleOpenNewTab() {
    const { html } = buildPreviewHtml(files, { includeConsoleBridge: false });
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener,noreferrer");
    window.setTimeout(() => URL.revokeObjectURL(url), 15_000);
  }

  const viewportWidthClass =
    viewport === "mobile"
      ? "w-[390px] max-w-full rounded-2xl border border-[#243454] shadow-2xl"
      : viewport === "tablet"
        ? "w-[768px] max-w-full rounded-2xl border border-[#243454] shadow-2xl"
        : "w-full";

  const content = (
    <section
      aria-label="Canlı önizleme"
      className={cn(
        "flex h-full min-h-0 flex-col bg-[#080c15]",
        fullscreen && "fixed inset-0 z-50"
      )}
    >
      {/* Preview Toolbar */}
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-[#19243b] bg-[#0c1220] px-3">
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "h-2 w-2 rounded-full",
              isGenerating
                ? "animate-pulse bg-violet-400"
                : hasRenderableWebApp
                  ? "bg-emerald-400"
                  : "bg-amber-400"
            )}
            aria-hidden="true"
          />
          <span className="text-xs font-semibold text-slate-200">
            Canlı Önizleme
          </span>
          {isGenerating && (
            <span className="rounded bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-medium text-violet-300">
              Güncelleniyor...
            </span>
          )}
        </div>

        {/* Viewport Switcher */}
        <div
          role="group"
          aria-label="Ekran boyutu seçici"
          className="hidden items-center gap-0.5 rounded-lg border border-[#1c2842] bg-[#090d16] p-0.5 sm:flex"
        >
          {(
            [
              { id: "desktop", label: "Masaüstü", icon: Desktop },
              { id: "tablet", label: "Tablet", icon: DeviceTablet },
              { id: "mobile", label: "Mobil", icon: DeviceMobile },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setViewport(id)}
              title={label}
              aria-label={label}
              className={cn(
                "cursor-pointer rounded-md p-1 transition-colors",
                viewport === id
                  ? "bg-[#1a2742] text-emerald-300"
                  : "text-slate-400 hover:text-slate-200"
              )}
            >
              <Icon size={14} aria-hidden="true" />
            </button>
          ))}
        </div>

        {/* Preview Actions */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleReload}
            title="Önizlemeyi yenile"
            aria-label="Önizlemeyi yenile"
            className="cursor-pointer rounded-lg border border-[#1e2c48] bg-[#10182b] p-1.5 text-slate-300 transition-colors hover:border-sky-400/50 hover:text-white"
          >
            <ArrowClockwise size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleOpenNewTab}
            title="Yeni sekmede aç"
            aria-label="Yeni sekmede aç"
            className="cursor-pointer rounded-lg border border-[#1e2c48] bg-[#10182b] p-1.5 text-slate-300 transition-colors hover:border-emerald-400/50 hover:text-white"
          >
            <ArrowSquareOut size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setFullscreen((f) => !f)}
            title={fullscreen ? "Tam ekrandan çık" : "Tam ekran önizleme"}
            aria-label={fullscreen ? "Tam ekrandan çık" : "Tam ekran önizleme"}
            className="cursor-pointer rounded-lg border border-[#1e2c48] bg-[#10182b] p-1.5 text-slate-300 transition-colors hover:border-violet-400/50 hover:text-white"
          >
            {fullscreen ? (
              <ArrowsInSimple size={13} aria-hidden="true" />
            ) : (
              <ArrowsOutSimple size={13} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Sandboxed Iframe Stage */}
      <div
        className={cn(
          "relative flex min-h-0 flex-1 justify-center overflow-auto bg-[#070a12]",
          viewport !== "desktop" ? "p-4" : "p-0"
        )}
      >
        <iframe
          key={reloadNonce}
          title="Vektor Codex Canlı Önizleme"
          srcDoc={srcDoc}
          sandbox="allow-scripts allow-modals allow-forms allow-popups allow-downloads"
          className={cn(
            "h-full bg-[#090d16] transition-all duration-200",
            viewportWidthClass
          )}
        />
      </div>

      {/* Collapsible Live Console Drawer */}
      <div className="shrink-0 border-t border-[#19243b] bg-[#0b101d]">
        <div className="flex h-9 items-center justify-between px-3">
          <button
            type="button"
            onClick={() => setConsoleOpen((o) => !o)}
            className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-300 hover:text-white"
          >
            <TerminalWindow
              size={14}
              className="text-sky-400"
              aria-hidden="true"
            />
            <span>Konsol</span>
            <span className="rounded bg-[#152038] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
              {logs.length}
            </span>
            {errorEntries.length > 0 && (
              <span className="flex items-center gap-1 rounded bg-red-500/15 px-1.5 py-0.5 font-mono text-[10px] text-red-300">
                <WarningCircle size={11} aria-hidden="true" />
                {errorEntries.length} hata
              </span>
            )}
            {consoleOpen ? (
              <CaretDown size={12} aria-hidden="true" />
            ) : (
              <CaretUp size={12} aria-hidden="true" />
            )}
          </button>

          <div className="flex items-center gap-1.5">
            {errorEntries.length > 0 && !isGenerating && (
              <button
                type="button"
                onClick={() =>
                  onAutoFixErrors(
                    Array.from(new Set(errorEntries.map((e) => e.message))).slice(
                      0,
                      5
                    )
                  )
                }
                className="flex cursor-pointer items-center gap-1 rounded-md border border-violet-400/40 bg-violet-500/15 px-2 py-0.5 text-[11px] font-medium text-violet-200 transition-colors hover:bg-violet-500/25"
              >
                <Sparkle size={11} weight="fill" aria-hidden="true" />
                <span>Hatayı Codex ile Düzelt</span>
              </button>
            )}
            {logs.length > 0 && (
              <button
                type="button"
                onClick={() => setLogs([])}
                title="Konsolu temizle"
                aria-label="Konsolu temizle"
                className="cursor-pointer rounded p-1 text-slate-400 hover:bg-[#162138] hover:text-slate-200"
              >
                <Broom size={13} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {consoleOpen && (
          <div className="max-h-36 overflow-y-auto border-t border-[#162138] bg-[#070b14] px-3 py-2 font-mono text-[11px]">
            {logs.length === 0 ? (
              <p className="text-slate-500">
                Henüz konsol çıktısı yok. Uygulama içindeki console.log ve çalışma
                zamanı hataları burada canlı görünür.
              </p>
            ) : (
              <div className="space-y-1">
                {logs.map((entry) => (
                  <div
                    key={entry.id}
                    className={cn(
                      "flex items-start gap-2 rounded px-1.5 py-0.5",
                      entry.level === "error"
                        ? "bg-red-500/10 text-red-300"
                        : entry.level === "warn"
                          ? "bg-amber-500/10 text-amber-200"
                          : entry.level === "info"
                            ? "text-sky-300"
                            : "text-slate-300"
                    )}
                  >
                    <span className="shrink-0 text-[10px] uppercase opacity-70">
                      [{entry.level}]
                    </span>
                    <span className="min-w-0 flex-1 break-all whitespace-pre-wrap">
                      {entry.message}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );

  return content;
}
