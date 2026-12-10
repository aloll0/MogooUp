import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Code,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Link2,
  ImagePlus,
  AtSign,
  Palette,
  Undo2,
  Redo2,
  RemoveFormatting,
  Minus,
  Check,
  X,
} from "lucide-react";
import { readImageAsDataUrl, sanitizeHtml, toSafeHtml, isRichTextEmpty } from "../../utils/richText";
import { UserAvatar } from "../UserAvatar";

export interface MentionCandidate {
  _id: string;
  fullName: string;
  email?: string;
  avatarUrl?: string;
  jobTitle?: string;
}

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  members?: MentionCandidate[];
  /** Smaller toolbar for comments */
  variant?: "full" | "compact";
  minHeight?: number;
  maxHeight?: number;
  autoFocus?: boolean;
  /** Ctrl/Cmd + Enter */
  onSubmit?: () => void;
  className?: string;
  /** Lets a parent reset or focus the editor */
  editorRef?: React.MutableRefObject<RichTextEditorHandle | null>;
  /** People who'd need extra access to see this task get a small "outside the space" tag */
  isOutside?: (userId: string) => boolean;
  /** Asked before a mention is inserted (e.g. to approve access). Return false to cancel it. */
  canMention?: (member: MentionCandidate) => boolean | Promise<boolean>;
}

export interface RichTextEditorHandle {
  focus: () => void;
  clear: () => void;
  setHtml: (html: string) => void;
  insertMentionTrigger: () => void;
}

const TEXT_COLORS = ["#f4f4f5", "#a1a1aa", "#b57ede", "#60a5fa", "#34d399", "#facc15", "#fb923c", "#f87171"];
const HIGHLIGHT_COLORS = ["transparent", "rgba(181,126,222,0.35)", "rgba(96,165,250,0.35)", "rgba(52,211,153,0.35)", "rgba(250,204,21,0.4)", "rgba(248,113,113,0.35)"];

type ActiveState = Record<string, boolean | string>;

const ToolButton: React.FC<{
  onClick: () => void;
  title: string;
  isActive?: boolean;
  children: React.ReactNode;
}> = ({ onClick, title, isActive, children }) => (
  <button
    type="button"
    title={title}
    aria-label={title}
    aria-pressed={isActive}
    onMouseDown={(e) => e.preventDefault()}
    onClick={onClick}
    className={`h-8 min-w-8 px-1.5 inline-flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
      isActive
        ? "bg-purple-600/20 text-purple-700 dark:text-purple-300"
        : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-white/10 hover:text-zinc-900 dark:hover:text-white"
    }`}
  >
    {children}
  </button>
);

const Divider = () => <span className="w-px h-5 bg-zinc-200 dark:bg-zinc-700/70 mx-0.5 shrink-0" />;

const exec = (command: string, value?: string) => {
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  document.execCommand(command, false, value);
};

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  value,
  onChange,
  placeholder,
  members = [],
  variant = "full",
  minHeight = 160,
  maxHeight,
  autoFocus,
  onSubmit,
  className = "",
  editorRef,
  isOutside,
  canMention,
}) => {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const rootRef = useRef<HTMLDivElement>(null);
  const editableRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastEmitted = useRef<string>("");
  const savedRange = useRef<Range | null>(null);

  const [isEmpty, setIsEmpty] = useState(() => isRichTextEmpty(value));
  const [active, setActive] = useState<ActiveState>({});
  const [openMenu, setOpenMenu] = useState<null | "color" | "link">(null);
  const [linkUrl, setLinkUrl] = useState("");
  const [hasExistingLink, setHasExistingLink] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // Mention popup state
  const [mention, setMention] = useState<null | { query: string; top: number; left: number }>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const mentionAnchor = useRef<{ node: Text; offset: number } | null>(null);

  const tr = (ar: string, en: string) => (isAr ? ar : en);

  // ---------- value sync ----------
  const emit = useCallback(() => {
    const el = editableRef.current;
    if (!el) return;
    const html = el.innerHTML;
    lastEmitted.current = html;
    setIsEmpty(isRichTextEmpty(html));
    onChange(html);
  }, [onChange]);

  useLayoutEffect(() => {
    const el = editableRef.current;
    if (!el) return;
    // Only overwrite the DOM when the change came from outside (reset, load, etc.)
    if (value !== lastEmitted.current) {
      const safe = toSafeHtml(value);
      el.innerHTML = safe;
      lastEmitted.current = value;
      setIsEmpty(isRichTextEmpty(safe));
    }
  }, [value]);

  useEffect(() => {
    try {
      exec("defaultParagraphSeparator", "p");
    } catch {
      /* not supported */
    }
    if (autoFocus) {
      const el = editableRef.current;
      if (el) {
        el.focus();
        const range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
    }
  }, [autoFocus]);

  // ---------- selection helpers ----------
  const selectionInside = () => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const range = sel.getRangeAt(0);
    if (!editableRef.current?.contains(range.commonAncestorContainer)) return null;
    return range;
  };

  const saveSelection = () => {
    const range = selectionInside();
    if (range) savedRange.current = range.cloneRange();
  };

  const restoreSelection = () => {
    const el = editableRef.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (!sel) return;
    if (savedRange.current) {
      sel.removeAllRanges();
      sel.addRange(savedRange.current);
    } else if (!selectionInside()) {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }
  };

  const refreshActive = useCallback(() => {
    if (!selectionInside()) return;
    const next: ActiveState = {};
    ["bold", "italic", "underline", "strikeThrough", "insertUnorderedList", "insertOrderedList", "justifyLeft", "justifyCenter", "justifyRight", "justifyFull"].forEach((cmd) => {
      try {
        next[cmd] = document.queryCommandState(cmd);
      } catch {
        next[cmd] = false;
      }
    });
    try {
      next.block = String(document.queryCommandValue("formatBlock") || "").toLowerCase();
    } catch {
      next.block = "";
    }
    setActive(next);
  }, []);

  useEffect(() => {
    const handler = () => {
      if (selectionInside()) {
        saveSelection();
        refreshActive();
      }
    };
    document.addEventListener("selectionchange", handler);
    return () => document.removeEventListener("selectionchange", handler);
  }, [refreshActive]);

  // Close popovers on outside click
  useEffect(() => {
    if (!openMenu && !mention) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (rootRef.current?.contains(target)) return;
      if ((target as HTMLElement).closest?.("[data-mention-popup]")) return;
      setOpenMenu(null);
      setMention(null);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [openMenu, mention]);

  // ---------- commands ----------
  /** Chrome nests <ul>/<ol> inside an aligned <p>; lift the list out and keep its alignment. */
  const liftListsOutOfParagraphs = () => {
    const el = editableRef.current;
    if (!el) return;
    const sel = window.getSelection();
    const anchor = sel && sel.rangeCount ? { node: sel.getRangeAt(0).startContainer, offset: sel.getRangeAt(0).startOffset } : null;
    el.querySelectorAll<HTMLElement>("p > ul, p > ol").forEach((list) => {
      const p = list.parentElement as HTMLElement;
      if (p.style.textAlign && !list.style.textAlign) list.style.textAlign = p.style.textAlign;
      p.replaceWith(...Array.from(p.childNodes));
    });
    if (anchor && el.contains(anchor.node)) {
      const r = document.createRange();
      r.setStart(anchor.node, Math.min(anchor.offset, anchor.node.nodeType === Node.TEXT_NODE ? (anchor.node.textContent || "").length : anchor.node.childNodes.length));
      r.collapse(true);
      sel?.removeAllRanges();
      sel?.addRange(r);
    }
  };

  const run = (command: string, val?: string) => {
    restoreSelection();
    exec(command, val);
    if (command === "insertUnorderedList" || command === "insertOrderedList") liftListsOutOfParagraphs();
    emit();
    refreshActive();
  };

  const runWithCss = (command: string, val: string) => {
    restoreSelection();
    exec("styleWithCSS", "true");
    exec(command, val);
    exec("styleWithCSS", "false");
    emit();
  };

  const toggleBlock = (tag: string) => {
    const current = String(active.block || "");
    run("formatBlock", current === tag ? "<p>" : `<${tag}>`);
  };

  const insertHtml = (html: string) => {
    restoreSelection();
    exec("insertHTML", html);
    emit();
  };

  const insertImages = async (files: File[]) => {
    const images = files.filter((f) => f.type.startsWith("image/"));
    for (const file of images) {
      try {
        const dataUrl = await readImageAsDataUrl(file, 1400);
        insertHtml(`<p><img src="${dataUrl}" alt="${(file.name || "image").replace(/"/g, "")}"></p><p><br></p>`);
      } catch {
        /* ignore unreadable file */
      }
    }
  };

  const applyLink = () => {
    let url = linkUrl.trim();
    if (!url) {
      setOpenMenu(null);
      return;
    }
    if (!/^(https?:|mailto:|tel:)/i.test(url)) url = `https://${url}`;
    restoreSelection();
    const range = selectionInside();
    if (range && !range.collapsed) {
      exec("createLink", url);
    } else {
      const safeText = url.replace(/</g, "&lt;");
      exec("insertHTML", `<a href="${url.replace(/"/g, "%22")}" target="_blank" rel="noopener noreferrer">${safeText}</a>&nbsp;`);
    }
    // make sure links open in a new tab
    editableRef.current?.querySelectorAll("a").forEach((a) => {
      a.setAttribute("target", "_blank");
      a.setAttribute("rel", "noopener noreferrer");
    });
    setLinkUrl("");
    setOpenMenu(null);
    emit();
  };

  // ---------- mentions ----------
  const filteredMembers = mention
    ? members
        .filter((m) => {
          const q = mention.query.toLowerCase();
          return !q || m.fullName?.toLowerCase().includes(q) || m.email?.toLowerCase().includes(q);
        })
    : [];

  const detectMention = () => {
    if (members.length === 0) return;
    const range = selectionInside();
    if (!range || !range.collapsed) {
      setMention(null);
      return;
    }
    const node = range.startContainer;
    if (node.nodeType !== Node.TEXT_NODE || node.parentElement?.closest("span.mention")) {
      setMention(null);
      return;
    }
    const text = (node.textContent || "").slice(0, range.startOffset);
    const at = text.lastIndexOf("@");
    if (at === -1) {
      setMention(null);
      return;
    }
    const before = at === 0 ? " " : text[at - 1];
    const query = text.slice(at + 1);
    if (!/\s/.test(before) && before !== " ") {
      setMention(null);
      return;
    }
    if (/\s/.test(query) || query.length > 30) {
      setMention(null);
      return;
    }
    mentionAnchor.current = { node: node as Text, offset: at };
    const rect = range.getBoundingClientRect();
    const fallback = editableRef.current?.getBoundingClientRect();
    const top = (rect.bottom || fallback?.top || 0) + 6;
    const left = rect.left || fallback?.left || 0;
    setMention({ query, top, left });
    setMentionIndex(0);
  };

  const selectMention = async (member: MentionCandidate) => {
    const anchor = mentionAnchor.current;
    const range = selectionInside();
    if (!anchor || !range) {
      setMention(null);
      return;
    }
    const end = { node: range.startContainer, offset: range.startOffset };
    if (canMention) {
      setMention(null);
      mentionAnchor.current = null;
      const ok = await canMention(member);
      if (!ok) {
        // Leave the typed @text alone and put the caret back where it was
        editableRef.current?.focus();
        const back = document.createRange();
        back.setStart(end.node, Math.min(end.offset, end.node.textContent?.length ?? 0));
        back.collapse(true);
        const s = window.getSelection();
        s?.removeAllRanges();
        s?.addRange(back);
        return;
      }
      if (!editableRef.current?.contains(anchor.node) || !editableRef.current?.contains(end.node)) return;
      editableRef.current.focus();
    }
    // Insert with DOM ranges: execCommand("insertHTML") lets Chrome hoist the
    // non-editable chip out of its paragraph.
    const delRange = document.createRange();
    delRange.setStart(anchor.node, anchor.offset);
    delRange.setEnd(end.node, end.offset);
    delRange.deleteContents();
    const chip = document.createElement("span");
    chip.className = "mention";
    chip.setAttribute("data-user-id", member._id);
    chip.textContent = `@${member.fullName || ""}`;
    const spacer = document.createTextNode(" ");
    delRange.insertNode(spacer);
    delRange.insertNode(chip);
    const caret = document.createRange();
    caret.setStart(spacer, 1);
    caret.collapse(true);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(caret);
    savedRange.current = caret.cloneRange();
    setMention(null);
    mentionAnchor.current = null;
    emit();
  };

  const insertMentionTrigger = () => {
    restoreSelection();
    const range = selectionInside();
    const prevChar = (() => {
      if (!range || range.startContainer.nodeType !== Node.TEXT_NODE) return " ";
      const t = range.startContainer.textContent || "";
      return range.startOffset > 0 ? t[range.startOffset - 1] : " ";
    })();
    exec("insertText", /\s/.test(prevChar) || prevChar === " " ? "@" : " @");
    emit();
    setTimeout(detectMention, 0);
  };

  if (editorRef) {
    editorRef.current = {
      focus: () => editableRef.current?.focus(),
      clear: () => {
        if (editableRef.current) editableRef.current.innerHTML = "";
        lastEmitted.current = "";
        setIsEmpty(true);
      },
      setHtml: (html: string) => {
        if (editableRef.current) editableRef.current.innerHTML = toSafeHtml(html);
        lastEmitted.current = html;
        setIsEmpty(isRichTextEmpty(html));
      },
      insertMentionTrigger,
    };
  }

  /**
   * Mention chips are ordinary inline spans, so the browser may type into them.
   * Keep them intact: text typed at the end of a chip moves after it, and a chip
   * whose name was partly deleted turns back into plain text.
   */
  const normalizeMentions = () => {
    const el = editableRef.current;
    if (!el) return;
    el.querySelectorAll<HTMLSpanElement>("span.mention").forEach((chip) => {
      const id = chip.getAttribute("data-user-id");
      const member = members.find((m) => m._id === id);
      const expected = member ? `@${member.fullName}` : chip.getAttribute("data-label") || "";
      if (!chip.getAttribute("data-label")) chip.setAttribute("data-label", expected || chip.textContent || "");
      const label = expected || chip.getAttribute("data-label") || "";
      const text = chip.textContent || "";
      if (!label || text === label) return;
      const sel = window.getSelection();
      if (text.startsWith(label)) {
        const extra = document.createTextNode(text.slice(label.length));
        chip.textContent = label;
        chip.after(extra);
        const caret = document.createRange();
        caret.setStart(extra, extra.length);
        caret.collapse(true);
        sel?.removeAllRanges();
        sel?.addRange(caret);
      } else {
        const plain = document.createTextNode(text);
        chip.replaceWith(plain);
        const caret = document.createRange();
        caret.setStart(plain, plain.length);
        caret.collapse(true);
        sel?.removeAllRanges();
        sel?.addRange(caret);
      }
    });
  };

  const mentionAtCaret = (): HTMLElement | null => {
    const range = selectionInside();
    if (!range) return null;
    const node = range.startContainer;
    const host = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element);
    return (host?.closest?.("span.mention") as HTMLElement | null) || null;
  };

  // ---------- events ----------
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const chipAtCaret = mentionAtCaret();
    if (chipAtCaret && (e.key === "Backspace" || e.key === "Delete")) {
      e.preventDefault();
      const after = document.createRange();
      after.setStartBefore(chipAtCaret);
      after.collapse(true);
      chipAtCaret.remove();
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(after);
      emit();
      return;
    }
    if (mention && filteredMembers.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setMentionIndex((i) => (i + 1) % filteredMembers.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setMentionIndex((i) => (i - 1 + filteredMembers.length) % filteredMembers.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        void selectMention(filteredMembers[mentionIndex] || filteredMembers[0]);
        return;
      }
    }
    if (e.key === "Escape" && mention) {
      e.preventDefault();
      e.stopPropagation();
      setMention(null);
      return;
    }
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && onSubmit) {
      e.preventDefault();
      onSubmit();
      return;
    }
    // Backspace right after a mention removes the whole chip
    if (e.key === "Backspace") {
      const range = selectionInside();
      if (range && range.collapsed) {
        const { startContainer, startOffset } = range;
        let prev: Node | null = null;
        if (startContainer.nodeType === Node.TEXT_NODE && startOffset === 0) prev = startContainer.previousSibling;
        if (startContainer.nodeType === Node.ELEMENT_NODE && startOffset > 0) prev = startContainer.childNodes[startOffset - 1];
        if (prev && prev.nodeType === Node.ELEMENT_NODE && (prev as Element).classList.contains("mention")) {
          e.preventDefault();
          prev.parentNode?.removeChild(prev);
          emit();
        }
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imageFiles = items
      .filter((it) => it.type.startsWith("image/"))
      .map((it) => it.getAsFile())
      .filter(Boolean) as File[];
    if (imageFiles.length > 0) {
      e.preventDefault();
      saveSelection();
      insertImages(imageFiles);
      return;
    }
    const html = e.clipboardData.getData("text/html");
    if (html) {
      e.preventDefault();
      // Keep structure (bold, lists, links) but drop foreign colours that break the dark theme
      const cleaned = sanitizeHtml(html);
      const doc = new DOMParser().parseFromString(`<body>${cleaned}</body>`, "text/html");
      doc.body.querySelectorAll<HTMLElement>("[style]").forEach((el) => {
        el.style.removeProperty("color");
        el.style.removeProperty("background-color");
        if (!el.getAttribute("style")) el.removeAttribute("style");
      });
      exec("insertHTML", doc.body.innerHTML);
      emit();
      return;
    }
    const text = e.clipboardData.getData("text/plain");
    if (text) {
      e.preventDefault();
      exec("insertText", text);
      emit();
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    setIsDragging(false);
    const files = Array.from(e.dataTransfer?.files || []).filter((f) => f.type.startsWith("image/"));
    if (files.length === 0) return;
    e.preventDefault();
    // place caret where the image was dropped
    const doc = document as Document & { caretRangeFromPoint?: (x: number, y: number) => Range | null };
    const range = doc.caretRangeFromPoint?.(e.clientX, e.clientY);
    if (range) {
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
      savedRange.current = range;
    }
    insertImages(files);
  };

  // ---------- toolbar ----------
  const iconCls = "h-4 w-4";
  const isCompact = variant === "compact";

  // In RTL the "start" side is the right side
  const alignButtons = [
    { cmd: "justifyRight", icon: <AlignRight className={iconCls} />, title: tr("محاذاة لليمين", "Align right") },
    { cmd: "justifyCenter", icon: <AlignCenter className={iconCls} />, title: tr("توسيط", "Center") },
    { cmd: "justifyLeft", icon: <AlignLeft className={iconCls} />, title: tr("محاذاة لليسار", "Align left") },
    { cmd: "justifyFull", icon: <AlignJustify className={iconCls} />, title: tr("ضبط النص", "Justify") },
  ];

  return (
    <div
      ref={rootRef}
      className={`rich-editor relative rounded-xl border bg-white dark:bg-zinc-950/60 transition-colors ${
        isDragging ? "border-purple-500 ring-2 ring-purple-500/30" : "border-zinc-200 dark:border-zinc-800 focus-within:border-purple-500/70 focus-within:ring-2 focus-within:ring-purple-500/20"
      } ${className}`}
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-0.5 px-1.5 py-1 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-900/60 rounded-t-xl">
        {!isCompact && (
          <>
            <ToolButton onClick={() => run("undo")} title={tr("تراجع", "Undo")}>
              <Undo2 className={iconCls} />
            </ToolButton>
            <ToolButton onClick={() => run("redo")} title={tr("إعادة", "Redo")}>
              <Redo2 className={iconCls} />
            </ToolButton>
            <Divider />
            <ToolButton onClick={() => toggleBlock("h2")} title={tr("عنوان كبير", "Heading")} isActive={active.block === "h2"}>
              <Heading2 className={iconCls} />
            </ToolButton>
            <ToolButton onClick={() => toggleBlock("h3")} title={tr("عنوان فرعي", "Subheading")} isActive={active.block === "h3"}>
              <Heading3 className={iconCls} />
            </ToolButton>
            <Divider />
          </>
        )}
        <ToolButton onClick={() => run("bold")} title={tr("عريض (Ctrl+B)", "Bold (Ctrl+B)")} isActive={!!active.bold}>
          <Bold className={iconCls} />
        </ToolButton>
        <ToolButton onClick={() => run("italic")} title={tr("مائل (Ctrl+I)", "Italic (Ctrl+I)")} isActive={!!active.italic}>
          <Italic className={iconCls} />
        </ToolButton>
        <ToolButton onClick={() => run("underline")} title={tr("تسطير (Ctrl+U)", "Underline (Ctrl+U)")} isActive={!!active.underline}>
          <Underline className={iconCls} />
        </ToolButton>
        <ToolButton onClick={() => run("strikeThrough")} title={tr("يتوسطه خط", "Strikethrough")} isActive={!!active.strikeThrough}>
          <Strikethrough className={iconCls} />
        </ToolButton>

        {!isCompact && (
          <div className="relative">
            <ToolButton
              onClick={() => {
                saveSelection();
                setOpenMenu(openMenu === "color" ? null : "color");
              }}
              title={tr("لون النص والتظليل", "Text colour & highlight")}
              isActive={openMenu === "color"}
            >
              <Palette className={iconCls} />
            </ToolButton>
            {openMenu === "color" && (
              <div className="absolute top-full mt-1 start-0 z-30 w-56 p-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xl space-y-3">
                <div>
                  <p className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 mb-1.5">{tr("لون النص", "Text colour")}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {TEXT_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          runWithCss("foreColor", c);
                          setOpenMenu(null);
                        }}
                        className="h-6 w-6 rounded-md border border-zinc-300 dark:border-zinc-600 cursor-pointer hover:scale-110 transition-transform"
                        style={{ backgroundColor: c }}
                        title={c}
                      />
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 mb-1.5">{tr("تظليل", "Highlight")}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {HIGHLIGHT_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          runWithCss("hiliteColor", c);
                          setOpenMenu(null);
                        }}
                        className="h-6 w-6 rounded-md border border-zinc-300 dark:border-zinc-600 cursor-pointer hover:scale-110 transition-transform flex items-center justify-center"
                        style={{ backgroundColor: c }}
                        title={c === "transparent" ? tr("بدون", "None") : c}
                      >
                        {c === "transparent" && <X className="h-3 w-3 text-zinc-400" />}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        <Divider />
        <ToolButton onClick={() => run("insertUnorderedList")} title={tr("قائمة نقطية", "Bullet list")} isActive={!!active.insertUnorderedList}>
          <List className={iconCls} />
        </ToolButton>
        <ToolButton onClick={() => run("insertOrderedList")} title={tr("قائمة مرقمة", "Numbered list")} isActive={!!active.insertOrderedList}>
          <ListOrdered className={iconCls} />
        </ToolButton>
        {!isCompact && (
          <>
            <ToolButton onClick={() => toggleBlock("blockquote")} title={tr("اقتباس", "Quote")} isActive={active.block === "blockquote"}>
              <Quote className={iconCls} />
            </ToolButton>
            <ToolButton onClick={() => toggleBlock("pre")} title={tr("كود", "Code block")} isActive={active.block === "pre"}>
              <Code className={iconCls} />
            </ToolButton>
            <ToolButton onClick={() => run("insertHorizontalRule")} title={tr("خط فاصل", "Divider line")}>
              <Minus className={iconCls} />
            </ToolButton>
            <Divider />
            {(isAr ? alignButtons : [alignButtons[2], alignButtons[1], alignButtons[0], alignButtons[3]]).map((b) => (
              <ToolButton key={b.cmd} onClick={() => run(b.cmd)} title={b.title} isActive={!!active[b.cmd]}>
                {b.icon}
              </ToolButton>
            ))}
          </>
        )}
        <Divider />
        <div className="relative">
          <ToolButton
            onClick={() => {
              saveSelection();
              const range = selectionInside() || savedRange.current;
              const existing = range?.startContainer?.parentElement?.closest("a");
              setHasExistingLink(!!existing);
              setLinkUrl(existing?.getAttribute("href") || "");
              setOpenMenu(openMenu === "link" ? null : "link");
            }}
            title={tr("إضافة رابط", "Add link")}
            isActive={openMenu === "link"}
          >
            <Link2 className={iconCls} />
          </ToolButton>
          {openMenu === "link" && (
            <div className="absolute top-full mt-1 start-0 z-30 w-72 p-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xl flex items-center gap-1.5">
              <input
                autoFocus
                dir="ltr"
                type="text"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    applyLink();
                  }
                  if (e.key === "Escape") setOpenMenu(null);
                }}
                placeholder="https://..."
                className="flex-1 min-w-0 px-2.5 py-1.5 text-sm rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 outline-none focus:border-purple-500"
              />
              <button
                type="button"
                onClick={applyLink}
                className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-purple-600 hover:bg-purple-700 text-white cursor-pointer"
                title={tr("تطبيق", "Apply")}
              >
                <Check className="h-4 w-4" />
              </button>
              {hasExistingLink && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    run("unlink");
                    setOpenMenu(null);
                  }}
                  className="h-8 px-2 inline-flex items-center justify-center rounded-lg text-xs text-zinc-500 hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                  title={tr("إزالة الرابط", "Remove link")}
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          )}
        </div>
        <ToolButton
          onClick={() => {
            saveSelection();
            fileInputRef.current?.click();
          }}
          title={tr("إدراج صورة", "Insert image")}
        >
          <ImagePlus className={iconCls} />
        </ToolButton>
        {members.length > 0 && (
          <ToolButton onClick={insertMentionTrigger} title={tr("منشن لعضو (@)", "Mention someone (@)")}>
            <AtSign className={iconCls} />
          </ToolButton>
        )}
        {!isCompact && (
          <ToolButton
            onClick={() => {
              run("removeFormat");
              run("formatBlock", "<p>");
            }}
            title={tr("مسح التنسيق", "Clear formatting")}
          >
            <RemoveFormatting className={iconCls} />
          </ToolButton>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files || []);
            e.target.value = "";
            insertImages(files);
          }}
        />
      </div>

      {/* Editable area */}
      <div className="relative">
        {isEmpty && placeholder && (
          <div className="pointer-events-none absolute inset-x-0 top-0 px-4 py-3 text-sm text-zinc-400 dark:text-zinc-500 select-none">
            {placeholder}
          </div>
        )}
        <div
          ref={editableRef}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label={placeholder}
          onInput={() => {
            normalizeMentions();
            emit();
            detectMention();
          }}
          onKeyDown={handleKeyDown}
          onKeyUp={(e) => {
            if (!["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"].includes(e.key)) detectMention();
          }}
          onClick={detectMention}
          onPaste={handlePaste}
          onDrop={handleDrop}
          onDragOver={(e) => {
            if (Array.from(e.dataTransfer.items || []).some((it) => it.kind === "file")) {
              e.preventDefault();
              setIsDragging(true);
            }
          }}
          onDragLeave={() => setIsDragging(false)}
          onBlur={saveSelection}
          className="rich-content rich-editable px-4 py-3 text-sm outline-none overflow-y-auto"
          style={{ minHeight, maxHeight }}
        />
      </div>

      {/* Mention picker (portal so modal overflow never clips it) */}
      {mention &&
        filteredMembers.length > 0 &&
        createPortal(
          <div
            data-mention-popup
            className="fixed z-[100] w-64 max-h-64 overflow-y-auto rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xl p-1"
            style={{
              top: Math.min(mention.top, window.innerHeight - 270),
              left: Math.max(8, Math.min(mention.left - (isAr ? 240 : 0), window.innerWidth - 270)),
            }}
            dir={isAr ? "rtl" : "ltr"}
          >
            <p className="px-2 pt-1.5 pb-1 text-[11px] font-semibold text-zinc-400">{tr("منشن عضو", "Mention a member")}</p>
            {filteredMembers.map((m, idx) => (
              <button
                key={m._id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setMentionIndex(idx)}
                ref={idx === mentionIndex ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
                onClick={() => void selectMention(m)}
                className={`w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg text-start cursor-pointer ${
                  idx === mentionIndex ? "bg-purple-600/15" : "hover:bg-zinc-100 dark:hover:bg-white/5"
                }`}
              >
                <UserAvatar name={m.fullName} url={m.avatarUrl} seed={m._id} size="sm" />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">{m.fullName}</span>
                  <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 truncate">{m.jobTitle || m.email}</span>
                </span>
                {isOutside?.(m._id) && (
                  <span className="ms-auto shrink-0 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                    {tr("خارج المساحة", "Outside space")}
                  </span>
                )}
              </button>
            ))}
          </div>,
          document.body
        )}
    </div>
  );
};
