"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  DownloadSimple,
  FileCode,
  FileText,
} from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

interface ExportMenuProps {
  onExportMarkdown: () => void;
  onExportJson: () => void;
  onCopyMarkdown: () => Promise<boolean>;
}

export function ExportMenu({
  onExportMarkdown,
  onExportJson,
  onCopyMarkdown,
}: ExportMenuProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handleOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  async function handleCopy() {
    const ok = await onCopyMarkdown();
    if (ok) {
      setCopied(true);
      window.setTimeout(() => {
        setCopied(false);
        setOpen(false);
      }, 900);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Sohbeti dışa aktar"
        title="Dışa Aktar"
        className={cn(
          "inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#1f2d4a] bg-[#11192b] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-[#324873] hover:text-white",
          open && "border-sky-400/60 bg-[#152036] text-white"
        )}
      >
        <DownloadSimple size={15} aria-hidden="true" />
        <span className="hidden md:inline">Dışa Aktar</span>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute top-full right-0 z-50 mt-2 w-56 overflow-hidden rounded-xl border border-[#243454] bg-[#0e1628] p-1.5 shadow-2xl shadow-black/60"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onExportMarkdown();
              setOpen(false);
            }}
            className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-slate-200 transition-colors hover:bg-[#17233d]"
          >
            <FileText size={15} className="text-sky-400" aria-hidden="true" />
            <div>
              <p className="font-medium">Markdown (.md) İndir</p>
              <p className="text-[10px] text-slate-400">Okunabilir sohbet belgesi</p>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onExportJson();
              setOpen(false);
            }}
            className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-slate-200 transition-colors hover:bg-[#17233d]"
          >
            <FileCode
              size={15}
              className="text-violet-400"
              aria-hidden="true"
            />
            <div>
              <p className="font-medium">JSON (.json) İndir</p>
              <p className="text-[10px] text-slate-400">Yapısal sohbet yedeği</p>
            </div>
          </button>

          <div className="my-1 border-t border-[#1c2842]" />

          <button
            type="button"
            role="menuitem"
            onClick={handleCopy}
            className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-slate-200 transition-colors hover:bg-[#17233d]"
          >
            {copied ? (
              <Check
                size={15}
                className="text-emerald-400"
                aria-hidden="true"
              />
            ) : (
              <Copy size={15} className="text-slate-400" aria-hidden="true" />
            )}
            <span className={copied ? "font-medium text-emerald-300" : ""}>
              {copied ? "Panoya Kopyalandı" : "Sohbeti Markdown Kopyala"}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
