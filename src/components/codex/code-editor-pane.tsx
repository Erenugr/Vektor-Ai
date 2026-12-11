"use client";

import {
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type FormEvent,
} from "react";
import hljs from "highlight.js";
import {
  Check,
  Code,
  Copy,
  DownloadSimple,
  FileCode,
  FileCss,
  FileHtml,
  FileJs,
  FileText,
  Plus,
  Trash,
  X,
} from "@phosphor-icons/react";
import type { CodexWorkspaceFile } from "@/lib/ai/codex-models";
import { detectLanguageFromPath } from "@/lib/codex/file-parser";
import { cn } from "@/lib/utils";

interface CodeEditorPaneProps {
  files: CodexWorkspaceFile[];
  activePath: string;
  streamingFile: string | null;
  isGenerating: boolean;
  onSelectFile: (path: string) => void;
  onUpdateFile: (path: string, content: string) => void;
  onCreateFile: (path: string) => void;
  onDeleteFile: (path: string) => void;
}

function getFileIcon(path: string) {
  const lower = path.toLowerCase();
  if (lower.endsWith(".html") || lower.endsWith(".htm")) {
    return <FileHtml size={14} className="text-orange-400" aria-hidden="true" />;
  }
  if (lower.endsWith(".css") || lower.endsWith(".scss")) {
    return <FileCss size={14} className="text-sky-400" aria-hidden="true" />;
  }
  if (
    lower.endsWith(".js") ||
    lower.endsWith(".mjs") ||
    lower.endsWith(".jsx")
  ) {
    return <FileJs size={14} className="text-amber-300" aria-hidden="true" />;
  }
  if (lower.endsWith(".ts") || lower.endsWith(".tsx") || lower.endsWith(".py")) {
    return <FileCode size={14} className="text-violet-400" aria-hidden="true" />;
  }
  return <FileText size={14} className="text-slate-400" aria-hidden="true" />;
}

function mapHighlightLanguage(lang: string): string {
  switch (lang) {
    case "html":
      return "xml";
    case "tsx":
    case "typescript":
      return "typescript";
    case "jsx":
    case "javascript":
      return "javascript";
    case "css":
    case "scss":
    case "json":
    case "python":
    case "sql":
    case "markdown":
    case "bash":
    case "xml":
      return lang;
    default:
      return "plaintext";
  }
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function CodeEditorPane({
  files,
  activePath,
  streamingFile,
  isGenerating,
  onSelectFile,
  onUpdateFile,
  onCreateFile,
  onDeleteFile,
}: CodeEditorPaneProps) {
  const [copied, setCopied] = useState(false);
  const [creatingFile, setCreatingFile] = useState(false);
  const [newFileName, setNewFileName] = useState("");
  const preRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);

  const activeFile = useMemo(
    () => files.find((f) => f.path === activePath) ?? files[0] ?? null,
    [files, activePath]
  );

  const lineCount = useMemo(() => {
    if (!activeFile) return 1;
    return Math.max(1, activeFile.content.split("\n").length);
  }, [activeFile]);

  const highlightedHtml = useMemo(() => {
    if (!activeFile) return "";
    const code = activeFile.content;
    if (!code) return "\n";
    const lang = mapHighlightLanguage(
      activeFile.language || detectLanguageFromPath(activeFile.path)
    );
    try {
      if (lang !== "plaintext" && hljs.getLanguage(lang)) {
        return hljs.highlight(code, { language: lang, ignoreIllegals: true })
          .value + "\n";
      }
      return escapeHtml(code) + "\n";
    } catch {
      return escapeHtml(code) + "\n";
    }
  }, [activeFile]);

  async function handleCopy() {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  }

  function handleDownloadFile() {
    if (!activeFile) return;
    const blob = new Blob([activeFile.content], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = activeFile.path.split("/").pop() || "code.txt";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    const cleaned = newFileName.trim().replace(/^\/+/, "");
    if (!cleaned) return;
    onCreateFile(cleaned);
    setNewFileName("");
    setCreatingFile(false);
  }

  function handleTextareaKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Tab" && activeFile) {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next =
        activeFile.content.slice(0, start) +
        "  " +
        activeFile.content.slice(end);
      onUpdateFile(activeFile.path, next);
      requestAnimationFrame(() => {
        target.selectionStart = start + 2;
        target.selectionEnd = start + 2;
      });
    }
  }

  function syncScroll(scrollTop: number, scrollLeft: number) {
    if (preRef.current) {
      preRef.current.scrollTop = scrollTop;
      preRef.current.scrollLeft = scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = scrollTop;
    }
  }

  return (
    <section
      aria-label="Kod editörü"
      className="flex h-full min-h-0 flex-col bg-[#0a0f1c]"
    >
      {/* File Tabs Bar */}
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-[#19243b] bg-[#0c1220] px-2">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-1">
          {files.map((file) => {
            const isActive = activeFile?.path === file.path;
            const isBeingStreamed = streamingFile === file.path && isGenerating;
            return (
              <div
                key={file.path}
                className={cn(
                  "group flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                  isActive
                    ? "border-violet-400/40 bg-[#152038] text-slate-50"
                    : "border-transparent bg-transparent text-slate-400 hover:bg-[#111a2e] hover:text-slate-200"
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelectFile(file.path)}
                  className="flex cursor-pointer items-center gap-1.5"
                >
                  {getFileIcon(file.path)}
                  <span className="font-mono text-[11.5px]">{file.path}</span>
                  {isBeingStreamed && (
                    <span
                      className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400"
                      title="Yazılıyor"
                    />
                  )}
                </button>
                {files.length > 1 && !isGenerating && (
                  <button
                    type="button"
                    onClick={() => onDeleteFile(file.path)}
                    aria-label={`${file.path} dosyasını sil`}
                    className="ml-0.5 cursor-pointer rounded p-0.5 text-slate-500 opacity-0 transition-opacity hover:bg-red-500/15 hover:text-red-300 group-hover:opacity-100"
                  >
                    <Trash size={11} aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}

          {creatingFile ? (
            <form
              onSubmit={handleCreateSubmit}
              className="flex shrink-0 items-center gap-1"
            >
              <input
                type="text"
                value={newFileName}
                onChange={(e) => setNewFileName(e.target.value)}
                placeholder="utils.js"
                autoFocus
                aria-label="Yeni dosya adı"
                className="w-28 rounded-md border border-sky-400/60 bg-[#090d16] px-2 py-0.5 font-mono text-[11px] text-slate-100 focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Dosya ekle"
                className="cursor-pointer rounded p-1 text-emerald-400 hover:bg-[#162138]"
              >
                <Check size={12} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreatingFile(false);
                  setNewFileName("");
                }}
                aria-label="İptal"
                className="cursor-pointer rounded p-1 text-slate-400 hover:bg-[#162138]"
              >
                <X size={12} aria-hidden="true" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setCreatingFile(true)}
              disabled={isGenerating}
              title="Yeni dosya ekle"
              aria-label="Yeni dosya ekle"
              className="flex shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-slate-400 transition-colors hover:bg-[#141f36] hover:text-slate-100 disabled:opacity-40"
            >
              <Plus size={13} aria-hidden="true" />
              <span className="hidden sm:inline">Dosya</span>
            </button>
          )}
        </div>

        {/* File Actions */}
        {activeFile && (
          <div className="flex shrink-0 items-center gap-1">
            <span className="hidden rounded bg-[#131d33] px-1.5 py-0.5 font-mono text-[10px] uppercase text-slate-400 xl:inline">
              {activeFile.language} · {lineCount} satır
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="flex cursor-pointer items-center gap-1 rounded-lg border border-[#1e2c48] bg-[#10182b] px-2 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:border-sky-400/50 hover:text-white"
            >
              {copied ? (
                <>
                  <Check
                    size={12}
                    className="text-emerald-400"
                    aria-hidden="true"
                  />
                  <span className="text-emerald-300">Kopyalandı</span>
                </>
              ) : (
                <>
                  <Copy size={12} aria-hidden="true" />
                  <span>Kopyala</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownloadFile}
              title="Bu dosyayı indir"
              aria-label="Bu dosyayı indir"
              className="cursor-pointer rounded-lg border border-[#1e2c48] bg-[#10182b] p-1.5 text-slate-300 transition-colors hover:border-emerald-400/50 hover:text-white"
            >
              <DownloadSimple size={13} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {/* Editor Surface with Line Numbers + Live Highlight Overlay */}
      {activeFile ? (
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          {/* Line Numbers Gutter */}
          <div
            ref={gutterRef}
            aria-hidden="true"
            className="w-12 shrink-0 select-none overflow-hidden border-r border-[#162138] bg-[#080c17] py-4 pr-3 text-right font-mono text-[12px] leading-[1.65] text-slate-600"
          >
            {Array.from({ length: lineCount }, (_, idx) => (
              <div key={idx}>{idx + 1}</div>
            ))}
          </div>

          {/* Synchronized Highlight Layer + Editable Textarea */}
          <div className="relative min-w-0 flex-1 overflow-hidden bg-[#0a0f1c]">
            <pre
              ref={preRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 m-0 overflow-hidden p-4 font-mono text-[12.5px] leading-[1.65] whitespace-pre tab-size-2"
            >
              <code
                className="hljs block font-mono text-[12.5px] leading-[1.65]"
                dangerouslySetInnerHTML={{ __html: highlightedHtml }}
              />
            </pre>

            <textarea
              value={activeFile.content}
              onChange={(e) => onUpdateFile(activeFile.path, e.target.value)}
              onKeyDown={handleTextareaKeyDown}
              onScroll={(e) =>
                syncScroll(
                  e.currentTarget.scrollTop,
                  e.currentTarget.scrollLeft
                )
              }
              readOnly={isGenerating}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              aria-label={`${activeFile.path} kod editörü`}
              className="relative z-10 h-full w-full resize-none overflow-auto bg-transparent p-4 font-mono text-[12.5px] leading-[1.65] whitespace-pre text-transparent caret-emerald-400 selection:bg-sky-500/30 focus:outline-none"
            />
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-slate-400">
          <Code size={28} aria-hidden="true" />
          <p className="text-xs">Düzenlenecek dosya seçin veya yeni dosya oluşturun.</p>
        </div>
      )}
    </section>
  );
}
