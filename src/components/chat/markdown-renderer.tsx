"use client";

import { isValidElement, useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";
import { Check, Copy, TerminalWindow } from "@phosphor-icons/react";

function extractTextFromNode(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractTextFromNode).join("");
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractTextFromNode(node.props.children);
  }
  return "";
}

function detectLanguage(children: ReactNode): string {
  if (isValidElement<{ className?: string }>(children)) {
    const className = children.props.className ?? "";
    const match = className.match(/language-([\w-]+)/);
    if (match?.[1]) {
      return match[1];
    }
  }
  return "kod";
}

function CodeBlock({ children }: { children?: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const language = detectLanguage(children);
  const rawCode = extractTextFromNode(children).replace(/\n$/, "");

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(rawCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  }

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-[#22304c] bg-[#0a0f1c]">
      <div className="flex items-center justify-between border-b border-[#1c2842] bg-[#10182a] px-3.5 py-2">
        <div className="flex items-center gap-2 font-mono text-xs text-slate-400">
          <TerminalWindow size={14} className="text-sky-400" aria-hidden="true" />
          <span>{language}</span>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#243454] bg-[#141f36] px-2.5 py-1 text-xs font-medium text-slate-300 transition-colors hover:border-sky-500/40 hover:text-slate-50"
          aria-label="Kodu panoya kopyala"
        >
          {copied ? (
            <>
              <Check size={13} className="text-emerald-400" aria-hidden="true" />
              <span className="text-emerald-300">Kopyalandı</span>
            </>
          ) : (
            <>
              <Copy size={13} aria-hidden="true" />
              <span>Kopyala</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[13px] leading-relaxed">
        {children}
      </pre>
    </div>
  );
}

export function MarkdownRenderer({ content }: { content: string }) {
  return (
    <div className="vektor-prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeHighlight, { ignoreMissing: true }]]}
        components={{
          pre({ children }) {
            return <CodeBlock>{children}</CodeBlock>;
          },
          a({ href, children }) {
            return (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
