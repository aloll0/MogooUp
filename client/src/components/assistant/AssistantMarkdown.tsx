import React, { useState } from "react";
import { Check, Copy } from "lucide-react";
import { copyToClipboard } from "../../utils/taskLink";

/**
 * A small, safe Markdown renderer for the assistant's answers (no HTML is ever injected).
 * Supports headings, paragraphs, bullet/numbered lists, quotes, rules, code blocks,
 * **bold**, *italic*, `code` and [links](...). Links to /t/<id> open the task inside the app.
 */

type Block =
  | { kind: "heading"; level: number; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "list"; ordered: boolean; items: { text: string; depth: number; marker?: string }[] }
  | { kind: "quote"; text: string }
  | { kind: "code"; lang: string; code: string }
  | { kind: "rule" };

const BULLET = /^(\s*)[-*•]\s+(.*)$/;
const NUMBERED = /^(\s*)([0-9٠-٩]+)[.)-]\s+(.*)$/;

function parseBlocks(src: string): Block[] {
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ kind: "paragraph", text: para.join("\n") });
    para = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = line.match(/^\s*```\s*([\w+-]*)\s*$/);
    if (fence) {
      flush();
      const code: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) code.push(lines[i++]);
      blocks.push({ kind: "code", lang: fence[1] || "", code: code.join("\n") });
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    const heading = line.match(/^\s*(#{1,6})\s+(.*)$/);
    if (heading) {
      flush();
      blocks.push({ kind: "heading", level: heading[1].length, text: heading[2].replace(/\s*#+\s*$/, "") });
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flush();
      blocks.push({ kind: "rule" });
      continue;
    }
    if (/^\s*>/.test(line)) {
      flush();
      const quote: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) quote.push(lines[i++].replace(/^\s*>\s?/, ""));
      i--;
      blocks.push({ kind: "quote", text: quote.join("\n") });
      continue;
    }
    const bullet = line.match(BULLET);
    const numbered = line.match(NUMBERED);
    if (bullet || numbered) {
      flush();
      const ordered = !bullet;
      const items: { text: string; depth: number; marker?: string }[] = [];
      while (i < lines.length) {
        const b = lines[i].match(BULLET);
        const n = lines[i].match(NUMBERED);
        if (b) items.push({ text: b[2], depth: Math.min(2, Math.floor(b[1].length / 2)) });
        else if (n) items.push({ text: n[3], depth: Math.min(2, Math.floor(n[1].length / 2)), marker: n[2] });
        else if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && items.length) items[items.length - 1].text += "\n" + lines[i].trim();
        else break;
        i++;
      }
      i--;
      blocks.push({ kind: "list", ordered, items });
      continue;
    }
    para.push(line);
  }
  flush();
  return blocks;
}

const INLINE = /(\*\*[^*]+\*\*|__[^_]+__|`[^`\n]+`|\[[^\]\n]+\]\([^)\s]+\)|\*[^*\n]+\*|_[^_\n]+_)/g;

function renderInline(text: string, onTaskLink: (taskId: string) => void, keyBase: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let last = 0;
  let idx = 0;
  const pushText = (t: string) => {
    t.split("\n").forEach((part, j) => {
      if (j) out.push(<br key={`${keyBase}-br-${idx}-${j}`} />);
      if (part) out.push(part);
    });
  };
  for (const m of text.matchAll(INLINE)) {
    const token = m[0];
    const at = m.index ?? 0;
    if (at > last) pushText(text.slice(last, at));
    const key = `${keyBase}-${idx++}`;
    if (token.startsWith("**") || token.startsWith("__")) {
      out.push(
        <strong key={key} className="font-semibold text-white">
          {renderInline(token.slice(2, -2), onTaskLink, key)}
        </strong>
      );
    } else if (token.startsWith("`")) {
      out.push(
        <code key={key} className="rounded-md bg-white/[0.08] px-1.5 py-0.5 font-mono text-[0.85em] text-[#ddb3f5]" dir="auto">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("[")) {
      const link = token.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
      const label = link?.[1] || token;
      const href = link?.[2] || "";
      const task = href.match(/^(?:https?:\/\/[^/]+)?\/t\/([a-f0-9]{24})\/?$/i);
      if (task) {
        out.push(
          <button
            key={key}
            type="button"
            onClick={() => onTaskLink(task[1])}
            className="inline-flex items-baseline gap-1 rounded-md bg-[#b57ede]/10 px-1.5 font-medium text-[#d7b4f2] underline decoration-[#b57ede]/40 underline-offset-4 transition hover:bg-[#b57ede]/20 hover:text-white"
          >
            {label}
          </button>
        );
      } else if (/^https?:\/\//i.test(href)) {
        out.push(
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[#d7b4f2] underline decoration-[#b57ede]/40 underline-offset-4 hover:text-white"
          >
            {label}
          </a>
        );
      } else {
        out.push(label);
      }
    } else {
      out.push(
        <em key={key} className="italic text-zinc-100">
          {token.slice(1, -1)}
        </em>
      );
    }
    last = at + token.length;
  }
  if (last < text.length) pushText(text.slice(last));
  return out;
}

const CodeBlock: React.FC<{ code: string; lang: string; copyLabel: string }> = ({ code, lang, copyLabel }) => {
  const [copied, setCopied] = useState(false);
  return (
    <div className="my-3 overflow-hidden rounded-xl border border-white/10 bg-black/50" dir="ltr">
      <div className="flex items-center justify-between border-b border-white/5 px-3 py-1.5 text-[11px] text-zinc-500">
        <span className="font-mono">{lang || "code"}</span>
        <button
          type="button"
          onClick={async () => {
            if (await copyToClipboard(code)) {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }
          }}
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 transition hover:bg-white/10 hover:text-zinc-200"
          aria-label={copyLabel}
        >
          {copied ? <Check className="h-3.5 w-3.5 text-[#c6ff00]" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 text-[12.5px] leading-6 text-zinc-200">
        <code className="font-mono">{code}</code>
      </pre>
    </div>
  );
};

/** Number shown before each top-level item of an ordered list (null = plain bullet). */
function numberItems(items: { depth: number; marker?: string }[], ordered: boolean): (string | null)[] {
  let n = 0;
  return items.map((item) => {
    if (!ordered || item.depth > 0) return null;
    n += 1;
    return item.marker || String(n);
  });
}

const Caret = () => (
  <span className="ms-0.5 inline-block h-[1.05em] w-[3px] translate-y-[3px] animate-pulse rounded-full bg-gradient-to-b from-[#c6ff00] to-[#b57ede]" />
);

interface Props {
  text: string;
  streaming?: boolean;
  onTaskLink: (taskId: string) => void;
  copyLabel: string;
}

export const AssistantMarkdown: React.FC<Props> = ({ text, streaming, onTaskLink, copyLabel }) => {
  const blocks = parseBlocks(text);
  const lastIndex = blocks.length - 1;

  return (
    <div className="space-y-2.5 break-words text-[14px] leading-7 text-zinc-200" dir="auto">
      {blocks.map((b, i) => {
        const caret = streaming && i === lastIndex && b.kind !== "code" ? <Caret /> : null;
        const key = `b${i}`;
        switch (b.kind) {
          case "heading":
            return (
              <h4 key={key} className={`font-bold text-white ${b.level <= 2 ? "text-[16px]" : "text-[15px]"} pt-1`}>
                {renderInline(b.text, onTaskLink, key)}
                {caret}
              </h4>
            );
          case "paragraph":
            return (
              <p key={key}>
                {renderInline(b.text, onTaskLink, key)}
                {caret}
              </p>
            );
          case "quote":
            return (
              <blockquote key={key} className="border-s-2 border-[#b57ede]/60 bg-[#b57ede]/[0.06] py-1.5 ps-3 pe-2 text-zinc-300 rounded-e-lg">
                {renderInline(b.text, onTaskLink, key)}
                {caret}
              </blockquote>
            );
          case "rule":
            return <hr key={key} className="border-white/10" />;
          case "code":
            return <CodeBlock key={key} code={b.code} lang={b.lang} copyLabel={copyLabel} />;
          case "list": {
            const markers = numberItems(b.items, b.ordered);
            return (
              <ul key={key} className="space-y-1.5">
                {b.items.map((item, j) => {
                  const marker = markers[j];
                  return (
                    <li key={`${key}-${j}`} className="flex gap-2.5" style={{ paddingInlineStart: item.depth * 18 }}>
                      {marker ? (
                        <span className="mt-[3px] flex h-[22px] min-w-[22px] items-center justify-center rounded-lg bg-[#b57ede]/15 px-1 text-[11px] font-bold text-[#d7b4f2]">
                          {marker}
                        </span>
                      ) : (
                        <span
                          className={`mt-[11px] h-1.5 w-1.5 shrink-0 rounded-full ${item.depth ? "bg-zinc-500" : "bg-gradient-to-br from-[#c6ff00] to-[#b57ede]"}`}
                        />
                      )}
                      <span className="min-w-0 flex-1">
                        {renderInline(item.text, onTaskLink, `${key}-${j}`)}
                        {j === b.items.length - 1 ? caret : null}
                      </span>
                    </li>
                  );
                })}
              </ul>
            );
          }
          default:
            return null;
        }
      })}
      {streaming && (blocks.length === 0 || blocks[lastIndex].kind === "code") ? <Caret /> : null}
    </div>
  );
};
