"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import Link from "next/link";
import {
  ArrowCounterClockwise,
  ArrowLeft,
  CaretDown,
  Check,
  Code,
  Columns,
  Crown,
  DownloadSimple,
  Eye,
  FileCode,
  ImageSquare,
  Lightning,
  PaperPlaneTilt,
  Plus,
  Sparkle,
  SpinnerGap,
  Stop,
  VideoCamera,
  WarningCircle,
} from "@phosphor-icons/react";
import { VektorLogo } from "@/components/brand/vektor-logo";
import { CodeEditorPane } from "@/components/codex/code-editor-pane";
import { LivePreviewPane } from "@/components/codex/live-preview-pane";
import {
  CODEX_ENGINES,
  CODEX_QUICK_REFINEMENTS,
  CODEX_STARTER_PRESETS,
  DEFAULT_CODEX_ENGINE_ID,
  INITIAL_CODEX_FILES,
  getCodexEngine,
  type CodexEngineId,
  type CodexWorkspaceFile,
} from "@/lib/ai/codex-models";
import {
  detectLanguageFromPath,
  mergeCodexFiles,
  parseCodexOutput,
} from "@/lib/codex/file-parser";
import { buildPreviewHtml } from "@/lib/codex/preview-bundler";
import { cn } from "@/lib/utils";

interface CodexChatTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  filesTouched?: string[];
  engineName?: string;
  isError?: boolean;
}

type DesktopViewMode = "split" | "code" | "preview";
type MobileTab = "assistant" | "code" | "preview";

const STORAGE_KEY = "vektor_codex_workspace_v1";

interface PersistedWorkspace {
  engineId: CodexEngineId;
  files: CodexWorkspaceFile[];
  messages: CodexChatTurn[];
}

export function CodexStudio() {
  const [engineId, setEngineId] = useState<CodexEngineId>(DEFAULT_CODEX_ENGINE_ID);
  const [engineMenuOpen, setEngineMenuOpen] = useState(false);

  const [files, setFiles] = useState<CodexWorkspaceFile[]>(INITIAL_CODEX_FILES);
  const [activePath, setActivePath] = useState<string>("index.html");
  const [snapshots, setSnapshots] = useState<CodexWorkspaceFile[][]>([]);

  const [messages, setMessages] = useState<CodexChatTurn[]>([]);
  const [prompt, setPrompt] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [streamingFile, setStreamingFile] = useState<string | null>(null);
  const [streamingSummary, setStreamingSummary] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<DesktopViewMode>("split");
  const [mobileTab, setMobileTab] = useState<MobileTab>("assistant");
  const [hydrated, setHydrated] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const engineDropdownRef = useRef<HTMLDivElement | null>(null);

  const activeEngine = useMemo(() => getCodexEngine(engineId), [engineId]);

  // Restore saved workspace from localStorage after mount (avoids SSR hydration mismatch)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<PersistedWorkspace>;
          if (
            parsed.engineId &&
            CODEX_ENGINES.some((e) => e.id === parsed.engineId)
          ) {
            setEngineId(parsed.engineId);
          }
          if (Array.isArray(parsed.files) && parsed.files.length > 0) {
            setFiles(parsed.files);
            setActivePath(parsed.files[0].path);
          }
          if (Array.isArray(parsed.messages)) {
            setMessages(parsed.messages.slice(-30));
          }
        }
      } catch {
        // Ignore storage errors
      } finally {
        setHydrated(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Persist workspace cleanly
  useEffect(() => {
    if (!hydrated || isGenerating) return;
    try {
      const payload: PersistedWorkspace = {
        engineId,
        files,
        messages: messages.slice(-30),
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota issues
    }
  }, [engineId, files, messages, hydrated, isGenerating]);

  // Close engine menu on outside click
  useEffect(() => {
    if (!engineMenuOpen) return;
    function onPointerDown(e: MouseEvent) {
      if (
        engineDropdownRef.current &&
        !engineDropdownRef.current.contains(e.target as Node)
      ) {
        setEngineMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [engineMenuOpen]);

  // Auto-scroll assistant chat
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, streamingSummary, isGenerating]);

  const handleUpdateFile = useCallback((path: string, content: string) => {
    setFiles((prev) =>
      prev.map((f) => (f.path === path ? { ...f, content } : f))
    );
  }, []);

  const handleCreateFile = useCallback((rawPath: string) => {
    const path = rawPath.trim().replace(/^\/+/, "");
    if (!path) return;
    setFiles((prev) => {
      if (prev.some((f) => f.path.toLowerCase() === path.toLowerCase())) {
        return prev;
      }
      return [
        ...prev,
        {
          path,
          content: "",
          language: detectLanguageFromPath(path),
        },
      ];
    });
    setActivePath(path);
  }, []);

  const handleDeleteFile = useCallback(
    (path: string) => {
      setFiles((prev) => {
        if (prev.length <= 1) return prev;
        const next = prev.filter((f) => f.path !== path);
        if (activePath === path && next[0]) {
          setActivePath(next[0].path);
        }
        return next;
      });
    },
    [activePath]
  );

  const handleUndoSnapshot = useCallback(() => {
    setSnapshots((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setFiles(last);
      if (last[0]) setActivePath(last[0].path);
      return prev.slice(0, -1);
    });
  }, []);

  const handleResetProject = useCallback(() => {
    if (isGenerating) {
      abortRef.current?.abort();
    }
    setSnapshots((prev) => [...prev.slice(-9), files]);
    setFiles(INITIAL_CODEX_FILES);
    setActivePath("index.html");
    setMessages([]);
    setPrompt("");
    setError(null);
    setStreamingFile(null);
    setStreamingSummary("");
  }, [files, isGenerating]);

  const handleExportStandaloneHtml = useCallback(() => {
    const { html } = buildPreviewHtml(files, { includeConsoleBridge: false });
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "vektor-codex-app.html";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [files]);

  const runCodexGeneration = useCallback(
    async (
      userPrompt: string,
      options?: { consoleErrors?: string[]; isFreshStarter?: boolean }
    ) => {
      const cleanedPrompt = userPrompt.trim();
      if (!cleanedPrompt || isGenerating) return;

      setError(null);
      setIsGenerating(true);
      setStreamingFile(null);
      setStreamingSummary("");
      setPrompt("");

      const baseFiles = options?.isFreshStarter ? [] : files;
      setSnapshots((prev) => [...prev.slice(-9), files]);

      const userTurn: CodexChatTurn = {
        id: `u-${Date.now()}`,
        role: "user",
        content: cleanedPrompt,
      };
      setMessages((prev) => [...prev, userTurn]);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const res = await fetch("/api/codex/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            prompt: cleanedPrompt,
            engineId,
            files: baseFiles,
            history: messages
              .filter((m) => !m.isError)
              .slice(-8)
              .map((m) => ({
                role: m.role,
                content: m.content,
              })),
            consoleErrors: options?.consoleErrors ?? [],
          }),
        });

        if (!res.ok) {
          let errMsg = "Kod üretilirken sunucu hatası oluştu.";
          try {
            const json = (await res.json()) as { error?: string };
            if (json.error) errMsg = json.error;
          } catch {
            // Keep default message
          }
          throw new Error(errMsg);
        }

        const reader = res.body?.getReader();
        if (!reader) {
          throw new Error("Yanıt akışı başlatılamadı.");
        }

        const decoder = new TextDecoder();
        let accumulated = "";
        let lastUiFlush = 0;

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          accumulated += decoder.decode(value, { stream: true });

          const now = Date.now();
          if (now - lastUiFlush > 85) {
            lastUiFlush = now;
            const liveParsed = parseCodexOutput(accumulated, true);
            if (liveParsed.summary) {
              setStreamingSummary(liveParsed.summary);
            }
            if (liveParsed.activeStreamingFile) {
              setStreamingFile(liveParsed.activeStreamingFile);
              setActivePath(liveParsed.activeStreamingFile);
            }
            if (liveParsed.files.length > 0) {
              setFiles((prev) =>
                mergeCodexFiles(
                  options?.isFreshStarter ? [] : prev,
                  liveParsed.files
                )
              );
            }
          }
        }

        // Final parse flush
        const finalParsed = parseCodexOutput(accumulated, false);
        const touchedPaths = finalParsed.files.map((f) => f.path);

        if (finalParsed.files.length > 0) {
          const merged = mergeCodexFiles(
            options?.isFreshStarter ? [] : files,
            finalParsed.files
          );
          setFiles(merged);
          const preferred =
            merged.find((f) => f.path.toLowerCase() === "index.html")?.path ??
            touchedPaths[0] ??
            merged[0]?.path;
          if (preferred) setActivePath(preferred);
        }

        const assistantTurn: CodexChatTurn = {
          id: `a-${Date.now()}`,
          role: "assistant",
          content:
            finalParsed.summary ||
            (touchedPaths.length > 0
              ? `${touchedPaths.length} dosya oluşturuldu ve canlı önizleme güncellendi.`
              : "Kod yanıtı tamamlandı."),
          filesTouched: touchedPaths,
          engineName: activeEngine.name,
        };
        setMessages((prev) => [...prev, assistantTurn]);

        // On mobile, switch straight to preview after generation finishes so user sees the result
        if (window.innerWidth < 1024 && touchedPaths.length > 0) {
          setMobileTab("preview");
        }
      } catch (err) {
        if (controller.signal.aborted) {
          setMessages((prev) => [
            ...prev,
            {
              id: `a-stop-${Date.now()}`,
              role: "assistant",
              content: "Kod üretimi kullanıcı tarafından durduruldu.",
              engineName: activeEngine.name,
            },
          ]);
        } else {
          const msg =
            err instanceof Error
              ? err.message
              : "Kod üretilirken beklenmeyen bir hata oluştu.";
          setError(msg);
          setMessages((prev) => [
            ...prev,
            {
              id: `a-err-${Date.now()}`,
              role: "assistant",
              content: msg,
              isError: true,
              engineName: activeEngine.name,
            },
          ]);
        }
      } finally {
        setIsGenerating(false);
        setStreamingFile(null);
        setStreamingSummary("");
        abortRef.current = null;
      }
    },
    [activeEngine.name, engineId, files, isGenerating, messages]
  );

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void runCodexGeneration(prompt);
  }

  function handleComposerKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void runCodexGeneration(prompt);
    }
  }

  function handleStop() {
    abortRef.current?.abort();
  }

  function handleAutoFixErrors(errors: string[]) {
    void runCodexGeneration(
      "Canlı önizleme konsolundaki çalışma zamanı hatalarını incele ve eksiksiz şekilde düzelt.",
      { consoleErrors: errors }
    );
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[#090d16] text-slate-100">
      {/* Top IDE Header */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#19243b] bg-[#0c1220] px-3 sm:px-4">
        {/* Left: Back + Brand + Cross-App Nav */}
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            href="/"
            className="flex items-center gap-1.5 rounded-lg border border-[#1e2c48] bg-[#10182b] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-sky-400/50 hover:text-white"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span className="hidden sm:inline">Sohbet</span>
          </Link>

          <div className="flex items-center gap-2">
            <VektorLogo size={26} />
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-semibold tracking-tight text-white">
                Vektor Codex
              </span>
              <span className="hidden rounded border border-violet-400/35 bg-violet-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-violet-200 md:inline">
                IDE
              </span>
            </div>
          </div>

          <nav
            aria-label="Vektor stüdyoları"
            className="ml-2 hidden items-center gap-1 xl:flex"
          >
            <Link
              href="/studio"
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs text-slate-400 transition-colors hover:bg-[#141f36] hover:text-emerald-300"
            >
              <ImageSquare size={14} aria-hidden="true" />
              <span>Vision</span>
            </Link>
            <Link
              href="/youtube"
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs text-slate-400 transition-colors hover:bg-[#141f36] hover:text-rose-300"
            >
              <VideoCamera size={14} aria-hidden="true" />
              <span>Video</span>
            </Link>
            <Link
              href="/plus"
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs text-slate-400 transition-colors hover:bg-[#141f36] hover:text-amber-300"
            >
              <Crown size={14} aria-hidden="true" />
              <span>Plus</span>
            </Link>
          </nav>
        </div>

        {/* Center: Codex Model Selector */}
        <div ref={engineDropdownRef} className="relative">
          <button
            type="button"
            onClick={() => setEngineMenuOpen((o) => !o)}
            disabled={isGenerating}
            aria-expanded={engineMenuOpen}
            aria-label="Kodlama motoru seç"
            className="flex cursor-pointer items-center gap-2 rounded-xl border border-violet-400/35 bg-[#121933] px-3 py-1.5 text-xs font-medium text-slate-100 transition-colors hover:border-violet-400/60 hover:bg-[#182142] disabled:opacity-60"
          >
            <Lightning
              size={14}
              weight="fill"
              className="text-violet-400"
              aria-hidden="true"
            />
            <span className="max-w-[135px] truncate sm:max-w-none">
              {activeEngine.name}
            </span>
            <span className="hidden rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300 sm:inline">
              {activeEngine.badge}
            </span>
            <CaretDown size={13} className="text-slate-400" aria-hidden="true" />
          </button>

          {engineMenuOpen && (
            <div className="absolute top-full left-1/2 z-50 mt-2 w-80 -translate-x-1/2 rounded-2xl border border-[#243454] bg-[#0e1526] p-2 shadow-2xl">
              <div className="px-2.5 py-1.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                Vektor Codex Motorları
              </div>
              <div className="space-y-1">
                {CODEX_ENGINES.map((engine) => {
                  const selected = engine.id === engineId;
                  return (
                    <button
                      key={engine.id}
                      type="button"
                      onClick={() => {
                        setEngineId(engine.id);
                        setEngineMenuOpen(false);
                      }}
                      className={cn(
                        "flex w-full cursor-pointer items-start justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors",
                        selected
                          ? "border-violet-400/50 bg-[#17213e]"
                          : "border-transparent hover:bg-[#131d34]"
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-white">
                            {engine.name}
                          </span>
                          <span className="rounded bg-violet-500/15 px-1.5 py-0.5 font-mono text-[10px] text-violet-200">
                            {engine.badge}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">
                            {engine.contextWindow}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                          {engine.tagline}
                        </p>
                      </div>
                      {selected && (
                        <Check
                          size={15}
                          className="mt-0.5 shrink-0 text-emerald-400"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right: Layout Mode + Undo + Export + New Project */}
        <div className="flex items-center gap-1.5">
          {/* Desktop View Mode Switcher */}
          <div
            role="group"
            aria-label="Görünüm modu"
            className="hidden items-center gap-0.5 rounded-xl border border-[#1c2842] bg-[#090d16] p-0.5 lg:flex"
          >
            {(
              [
                { id: "split", label: "Bölünmüş", icon: Columns },
                { id: "code", label: "Kod", icon: Code },
                { id: "preview", label: "Önizleme", icon: Eye },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setViewMode(id)}
                className={cn(
                  "flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors",
                  viewMode === id
                    ? "bg-[#1a2742] text-white"
                    : "text-slate-400 hover:text-slate-200"
                )}
              >
                <Icon size={13} aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {snapshots.length > 0 && (
            <button
              type="button"
              onClick={handleUndoSnapshot}
              disabled={isGenerating}
              title="Önceki sürüme geri dön"
              aria-label="Önceki sürüme geri dön"
              className="cursor-pointer rounded-xl border border-[#1e2c48] bg-[#10182b] p-2 text-slate-300 transition-colors hover:border-amber-400/50 hover:text-white disabled:opacity-40"
            >
              <ArrowCounterClockwise size={14} aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={handleExportStandaloneHtml}
            title="Tek dosya HTML olarak indir"
            className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-1.5 text-xs font-medium text-emerald-200 transition-colors hover:border-emerald-400/60 hover:bg-emerald-500/20"
          >
            <DownloadSimple size={14} aria-hidden="true" />
            <span className="hidden md:inline">İndir</span>
          </button>

          <button
            type="button"
            onClick={handleResetProject}
            title="Yeni proje başlat"
            aria-label="Yeni proje başlat"
            className="flex cursor-pointer items-center gap-1 rounded-xl border border-[#1e2c48] bg-[#10182b] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-sky-400/50 hover:text-white"
          >
            <Plus size={14} aria-hidden="true" />
            <span className="hidden xl:inline">Yeni</span>
          </button>
        </div>
      </header>

      {/* Mobile Tab Switcher */}
      <div className="flex shrink-0 items-center border-b border-[#19243b] bg-[#0b101d] p-1 lg:hidden">
        {(
          [
            { id: "assistant", label: "Asistan", icon: Sparkle },
            { id: "code", label: `Kod (${files.length})`, icon: Code },
            { id: "preview", label: "Canlı Önizleme", icon: Eye },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setMobileTab(id)}
            className={cn(
              "flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors",
              mobileTab === id
                ? "bg-[#17233d] text-white"
                : "text-slate-400 hover:text-slate-200"
            )}
          >
            <Icon size={14} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Main Workspace Area */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Pane: AI Coding Assistant */}
        <aside
          aria-label="Vektor Codex Asistanı"
          className={cn(
            "flex h-full min-h-0 w-full flex-col border-r border-[#19243b] bg-[#0b111e] lg:w-[360px] lg:shrink-0 xl:w-[395px]",
            mobileTab !== "assistant" && "hidden lg:flex"
          )}
        >
          {/* Thread / Empty Starter State */}
          <div className="min-h-0 flex-1 overflow-y-auto p-3.5">
            {messages.length === 0 && !isGenerating ? (
              <div className="space-y-4">
                <div className="rounded-2xl border border-violet-500/25 bg-gradient-to-br from-[#131b35] via-[#0f1629] to-[#0c1220] p-4">
                  <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                    <Sparkle size={12} weight="fill" aria-hidden="true" />
                    <span>Canlı Kod &amp; Önizleme Stüdyosu</span>
                  </div>
                  <h1 className="text-base font-semibold tracking-tight text-white">
                    Ne inşa edelim?
                  </h1>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">
                    Web uygulaması, panel, oyun, landing page veya script iste —{" "}
                    <strong className="text-slate-200">{activeEngine.name}</strong>{" "}
                    çoklu dosyaları yazar ve sağda anında canlı çalıştırır.
                  </p>
                </div>

                <div>
                  <p className="mb-2 text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
                    Tek Tıkla Başlat
                  </p>
                  <div className="space-y-2">
                    {CODEX_STARTER_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          void runCodexGeneration(preset.prompt, {
                            isFreshStarter: true,
                          })
                        }
                        className="group flex w-full cursor-pointer flex-col items-start rounded-xl border border-[#1c2842] bg-[#10182b] p-3 text-left transition-colors hover:border-violet-400/50 hover:bg-[#152038]"
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-100 group-hover:text-white">
                            {preset.title}
                          </span>
                          <span className="rounded bg-[#1a2742] px-1.5 py-0.5 font-mono text-[10px] text-violet-300">
                            {preset.tag}
                          </span>
                        </div>
                        <span className="mt-1 text-[11px] text-slate-400">
                          {preset.subtitle}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {messages.map((turn) => (
                  <div
                    key={turn.id}
                    className={cn(
                      "rounded-2xl border p-3 text-xs leading-relaxed",
                      turn.role === "user"
                        ? "ml-6 border-sky-500/25 bg-[#132038] text-slate-100"
                        : turn.isError
                          ? "border-red-500/35 bg-red-500/10 text-red-200"
                          : "mr-2 border-[#1d2b47] bg-[#10182b] text-slate-200"
                    )}
                  >
                    <div className="mb-1 flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wide">
                      <span
                        className={
                          turn.role === "user"
                            ? "text-sky-300"
                            : turn.isError
                              ? "text-red-300"
                              : "text-emerald-300"
                        }
                      >
                        {turn.role === "user"
                          ? "Sen"
                          : turn.engineName ?? "Vektor Codex"}
                      </span>
                    </div>

                    <p className="whitespace-pre-wrap">{turn.content}</p>

                    {turn.filesTouched && turn.filesTouched.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-[#1c2842] pt-2">
                        {turn.filesTouched.map((filePath) => (
                          <button
                            key={filePath}
                            type="button"
                            onClick={() => {
                              setActivePath(filePath);
                              setMobileTab("code");
                            }}
                            className="flex cursor-pointer items-center gap-1 rounded-md border border-[#243454] bg-[#0b1222] px-2 py-0.5 font-mono text-[10.5px] text-sky-300 transition-colors hover:border-violet-400/50 hover:text-white"
                          >
                            <FileCode size={11} aria-hidden="true" />
                            <span>{filePath}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}

                {/* Live Streaming Progress Card */}
                {isGenerating && (
                  <div className="mr-2 rounded-2xl border border-violet-500/35 bg-[#121933] p-3 text-xs">
                    <div className="flex items-center gap-2 text-violet-200">
                      <SpinnerGap
                        size={14}
                        className="animate-spin text-emerald-400"
                        aria-hidden="true"
                      />
                      <span className="font-semibold">
                        {streamingFile
                          ? `${streamingFile} yazılıyor...`
                          : `${activeEngine.name} kodu hazırlıyor...`}
                      </span>
                    </div>
                    {streamingSummary && (
                      <p className="mt-2 text-[11.5px] leading-relaxed text-slate-300">
                        {streamingSummary}
                      </p>
                    )}
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>
            )}
          </div>

          {/* Quick Refinement Chips */}
          {messages.length > 0 && !isGenerating && (
            <div className="flex shrink-0 gap-1.5 overflow-x-auto border-t border-[#162138] px-3 py-2">
              {CODEX_QUICK_REFINEMENTS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => void runCodexGeneration(chip)}
                  className="shrink-0 cursor-pointer rounded-full border border-[#223252] bg-[#10182b] px-2.5 py-1 text-[11px] text-slate-300 transition-colors hover:border-emerald-400/50 hover:text-white"
                >
                  {chip}
                </button>
              ))}
            </div>
          )}

          {/* Error Banner */}
          {error && (
            <div className="mx-3 mb-2 flex items-start gap-2 rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-[11.5px] text-red-200">
              <WarningCircle
                size={15}
                className="mt-0.5 shrink-0 text-red-400"
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          )}

          {/* Prompt Composer */}
          <form
            onSubmit={handleFormSubmit}
            className="shrink-0 border-t border-[#19243b] bg-[#0a0f1c] p-3"
          >
            <div className="rounded-2xl border border-[#233354] bg-[#0d1424] p-2 focus-within:border-violet-400/60">
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={handleComposerKeyDown}
                rows={3}
                disabled={isGenerating}
                placeholder="Ne kodlamak veya değiştirmek istersin? (örn: 'Modern bir döviz çevirici ve canlı grafik paneli yaz')"
                aria-label="Vektor Codex komutu"
                className="w-full resize-none bg-transparent px-1.5 py-1 text-xs leading-relaxed text-slate-100 placeholder:text-slate-500 focus:outline-none disabled:opacity-60"
              />
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <span className="px-1.5 text-[10.5px] text-slate-500">
                  Enter gönder · Shift+Enter yeni satır
                </span>

                {isGenerating ? (
                  <button
                    type="button"
                    onClick={handleStop}
                    className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-red-500/20 px-3 py-1.5 text-xs font-semibold text-red-200 transition-colors hover:bg-red-500/30"
                  >
                    <Stop size={13} weight="fill" aria-hidden="true" />
                    <span>Durdur</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!prompt.trim()}
                    className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <PaperPlaneTilt size={13} weight="fill" aria-hidden="true" />
                    <span>Kodla</span>
                  </button>
                )}
              </div>
            </div>
          </form>
        </aside>

        {/* Right Pane: Code Editor + Live Preview */}
        <main className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
          {/* Code Editor Panel */}
          <div
            className={cn(
              "h-full min-h-0 min-w-0 flex-1 border-r border-[#19243b]",
              // Mobile visibility
              mobileTab !== "code" && "hidden lg:block",
              // Desktop viewMode visibility
              viewMode === "preview" && "lg:hidden"
            )}
          >
            <CodeEditorPane
              files={files}
              activePath={activePath}
              streamingFile={streamingFile}
              isGenerating={isGenerating}
              onSelectFile={setActivePath}
              onUpdateFile={handleUpdateFile}
              onCreateFile={handleCreateFile}
              onDeleteFile={handleDeleteFile}
            />
          </div>

          {/* Live Preview Panel */}
          <div
            className={cn(
              "h-full min-h-0 min-w-0 flex-1",
              // Mobile visibility
              mobileTab !== "preview" && "hidden lg:block",
              // Desktop viewMode visibility
              viewMode === "code" && "lg:hidden"
            )}
          >
            <LivePreviewPane
              files={files}
              isGenerating={isGenerating}
              onAutoFixErrors={handleAutoFixErrors}
            />
          </div>
        </main>
      </div>
    </div>
  );
}
