"use client";

import React, { useEffect, useId, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";

let mermaidInitialized = false;

function MermaidBlock({ chart }: { chart: string }) {
  const reactId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [svg, setSvg] = useState<string>("");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function renderChart() {
      try {
        const mermaid = (await import("mermaid")).default;
        if (!mermaidInitialized) {
          mermaid.initialize({
            startOnLoad: false,
            securityLevel: "strict",
            theme: "neutral",
          });
          mermaidInitialized = true;
        }
        const { svg: rendered } = await mermaid.render(`mmd_${reactId}`, chart);
        if (active) {
          setSvg(rendered);
          setErr(null);
        }
      } catch (e) {
        if (active) {
          setErr(e instanceof Error ? e.message : "Syntax Mermaid tidak valid.");
        }
      }
    }
    renderChart();
    return () => {
      active = false;
    };
  }, [chart, reactId]);

  if (err) {
    return (
      <div className="my-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
        <div className="font-semibold">Mermaid Diagram Error:</div>
        <pre className="mt-1 font-mono-code text-[11px] whitespace-pre-wrap">{err}</pre>
      </div>
    );
  }

  return (
    <div
      className="my-4 flex justify-center overflow-x-auto rounded-lg border border-slate-200 bg-white p-4"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

export function MarkdownRenderer({ content }: { content: string }) {
  return (
    <div className="prose-ims space-y-3 text-sm leading-relaxed text-slate-800">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSanitize]}
        components={{
          h1: ({ children }) => (
            <h1 className="border-b border-slate-200 pb-2 text-xl font-bold text-slate-900">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="mt-5 text-base font-bold text-slate-900">{children}</h2>
          ),
          h3: ({ children }) => (
            <h3 className="mt-4 text-sm font-semibold text-slate-900">{children}</h3>
          ),
          ul: ({ children }) => <ul className="list-disc pl-5 space-y-1">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal pl-5 space-y-1">{children}</ol>,
          table: ({ children }) => (
            <div className="overflow-x-auto my-3">
              <table className="w-full border-collapse border border-slate-200 text-xs">
                {children}
              </table>
            </div>
          ),
          th: ({ children }) => (
            <th className="border border-slate-200 bg-slate-50 px-3 py-2 text-left font-semibold text-slate-700">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="border border-slate-200 px-3 py-2 text-slate-700">{children}</td>
          ),
          blockquote: ({ children }) => (
            <blockquote className="border-l-4 border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-700">
              {children}
            </blockquote>
          ),
          code: ({ className, children, ...props }) => {
            const match = /language-(\w+)/.exec(className || "");
            const lang = match?.[1];
            const raw = String(children).replace(/\n$/, "");

            if (lang === "mermaid") {
              return <MermaidBlock chart={raw} />;
            }

            if (lang || raw.includes("\n")) {
              return (
                <pre className="my-3 overflow-x-auto rounded-lg bg-slate-950 p-3.5 font-mono-code text-xs text-slate-100">
                  <code {...props}>{raw}</code>
                </pre>
              );
            }

            return (
              <code
                className="rounded bg-slate-100 px-1.5 py-0.5 font-mono-code text-xs text-slate-900"
                {...props}
              >
                {children}
              </code>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
