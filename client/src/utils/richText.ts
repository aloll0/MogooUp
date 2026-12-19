/**
 * Rich text helpers shared by the description editor, comments and any place
 * that shows a task description.
 *
 * Task descriptions used to be plain text with markdown-style images
 * (`![name](data:image/...)`). New descriptions are stored as sanitized HTML.
 * Everything that renders or previews a description should go through these
 * helpers so both formats keep working.
 */

const ALLOWED_TAGS = new Set([
  "P", "BR", "DIV", "SPAN",
  "B", "STRONG", "I", "EM", "U", "S", "STRIKE", "DEL", "MARK", "SUB", "SUP",
  "H1", "H2", "H3", "H4",
  "UL", "OL", "LI",
  "BLOCKQUOTE", "PRE", "CODE", "HR",
  "A", "IMG", "FONT",
]);

// Tags whose whole subtree is dropped (never unwrapped into text)
const DROP_TAGS = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "NOSCRIPT", "TEMPLATE", "SVG", "MATH", "LINK", "META", "TITLE", "HEAD"]);

const ALLOWED_STYLE_PROPS = new Set(["text-align", "color", "background-color", "font-weight", "font-style", "text-decoration", "direction"]);

const SAFE_COLOR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\)|[a-z]{3,20})$/i;
const SAFE_URL = /^(https?:|mailto:|tel:)/i;
const SAFE_IMG = /^(https?:|data:image\/(png|jpe?g|gif|webp|bmp);base64,)/i;

const escapeHtml = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/** True when a stored string is already HTML produced by the rich editor. */
export const isHtmlContent = (value?: string | null): boolean => {
  if (!value) return false;
  // Editor output may start with bare text ("hello <span class="mention">…"), so look anywhere
  return /<(p|div|h[1-6]|ul|ol|li|blockquote|pre|img|span|b|strong|i|em|u|s|br|a|hr|font)(\s[^>]*)?\/?>/i.test(value);
};

const BLOCK_TAGS = new Set(["P", "DIV", "H1", "H2", "H3", "H4", "UL", "OL", "BLOCKQUOTE", "PRE", "HR"]);

const sanitizeStyle = (style: string): string => {
  const out: string[] = [];
  style.split(";").forEach((decl) => {
    const idx = decl.indexOf(":");
    if (idx === -1) return;
    const prop = decl.slice(0, idx).trim().toLowerCase();
    const val = decl.slice(idx + 1).trim();
    if (!ALLOWED_STYLE_PROPS.has(prop) || !val || /url\(|expression|javascript:/i.test(val)) return;
    if (prop === "text-align" && !/^(left|right|center|justify|start|end)$/i.test(val)) return;
    if (prop === "direction" && !/^(rtl|ltr)$/i.test(val)) return;
    if ((prop === "color" || prop === "background-color") && !SAFE_COLOR.test(val)) return;
    if (prop === "font-weight" && !/^(bold|normal|[1-9]00)$/i.test(val)) return;
    if (prop === "font-style" && !/^(italic|normal)$/i.test(val)) return;
    if (prop === "text-decoration" && !/^[a-z\s-]+$/i.test(val)) return;
    out.push(`${prop}: ${val}`);
  });
  return out.join("; ");
};

const cleanNode = (node: Node, doc: Document): Node | DocumentFragment | null => {
  if (node.nodeType === Node.TEXT_NODE) {
    return doc.createTextNode(node.textContent || "");
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return null;

  const el = node as Element;
  const tag = el.tagName.toUpperCase();

  if (DROP_TAGS.has(tag)) return null;

  const cleanChildren = (target: Node) => {
    el.childNodes.forEach((child) => {
      const cleaned = cleanNode(child, doc);
      if (cleaned) target.appendChild(cleaned);
    });
  };

  if (!ALLOWED_TAGS.has(tag)) {
    // Unknown wrapper (e.g. <section>, <table>): keep its content only
    const frag = doc.createDocumentFragment();
    cleanChildren(frag);
    return frag;
  }

  // <font color> comes from execCommand("foreColor") in some browsers: convert to span
  const outTag = tag === "FONT" ? "SPAN" : tag;
  const out = doc.createElement(outTag.toLowerCase());

  if (tag === "FONT") {
    const color = el.getAttribute("color");
    if (color && SAFE_COLOR.test(color)) out.setAttribute("style", `color: ${color}`);
  }

  const style = el.getAttribute("style");
  if (style) {
    const safe = sanitizeStyle(style);
    if (safe) {
      const existing = out.getAttribute("style");
      out.setAttribute("style", existing ? `${existing}; ${safe}` : safe);
    }
  }

  const align = el.getAttribute("align");
  if (align && /^(left|right|center|justify)$/i.test(align)) {
    const existing = out.getAttribute("style");
    out.setAttribute("style", existing ? `${existing}; text-align: ${align}` : `text-align: ${align}`);
  }

  const dir = el.getAttribute("dir");
  if (dir && /^(rtl|ltr|auto)$/i.test(dir)) out.setAttribute("dir", dir);

  if (tag === "A") {
    const href = (el.getAttribute("href") || "").trim();
    if (SAFE_URL.test(href)) {
      out.setAttribute("href", href);
      out.setAttribute("target", "_blank");
      out.setAttribute("rel", "noopener noreferrer");
    }
  }

  if (tag === "IMG") {
    const src = (el.getAttribute("src") || "").trim();
    if (!SAFE_IMG.test(src)) return null;
    out.setAttribute("src", src);
    const alt = el.getAttribute("alt");
    if (alt) out.setAttribute("alt", alt.slice(0, 200));
    return out;
  }

  if (tag === "SPAN" && el.classList.contains("mention")) {
    const userId = el.getAttribute("data-user-id") || "";
    if (/^[a-f0-9]{24}$/i.test(userId)) {
      // No contenteditable="false": Chrome treats non-editable inlines as paragraph
      // boundaries, which breaks alignment/lists. The editor keeps chips intact instead.
      out.setAttribute("class", "mention");
      out.setAttribute("data-user-id", userId);
      out.textContent = el.textContent || "";
      return out;
    }
  }

  if (tag === "LI" && el.getAttribute("data-checked") !== null) {
    out.setAttribute("data-checked", el.getAttribute("data-checked") === "true" ? "true" : "false");
  }

  cleanChildren(out);
  return out;
};

/** Allow-list sanitizer. Rebuilds the DOM from scratch so no unknown attribute survives. */
export const sanitizeHtml = (html: string): string => {
  if (!html) return "";
  if (typeof window === "undefined" || typeof DOMParser === "undefined") return escapeHtml(html);
  const parsed = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const outDoc = document.implementation.createHTMLDocument("");
  const cleanedRoot = outDoc.createElement("div");
  parsed.body.childNodes.forEach((child) => {
    const cleaned = cleanNode(child, outDoc);
    if (cleaned) cleanedRoot.appendChild(cleaned);
  });
  // Wrap loose top-level text/inline runs in <p> so every stored value is block-structured
  const container = outDoc.createElement("div");
  let pending: HTMLElement | null = null;
  Array.from(cleanedRoot.childNodes).forEach((node) => {
    const isBlock = node.nodeType === Node.ELEMENT_NODE && BLOCK_TAGS.has((node as Element).tagName);
    if (isBlock) {
      pending = null;
      container.appendChild(node);
      return;
    }
    if (node.nodeType === Node.TEXT_NODE && !(node.textContent || "").trim() && !pending) return;
    if (!pending) {
      pending = outDoc.createElement("p");
      container.appendChild(pending);
    }
    pending.appendChild(node);
  });
  return container.innerHTML;
};

const linkify = (escapedLine: string) =>
  escapedLine.replace(/(https?:\/\/[^\s<>"']+)/g, (url) => {
    const clean = url.replace(/[.,;!?)]+$/, "");
    const trailing = url.slice(clean.length);
    return `<a href="${clean}" target="_blank" rel="noopener noreferrer">${clean}</a>${trailing}`;
  });

/** Converts a legacy plain-text / markdown-image description into HTML. */
export const legacyTextToHtml = (rawText: string): string => {
  if (!rawText) return "";
  // Old descriptions often had run-on numbered points ("1- foo 2- bar") on one line
  const text = rawText
    .replace(/([^\n])\s+(?=\d{1,2}\s*[-–—]\s+)/g, "$1\n")
    .replace(/(https?:\/\/[^\s)]+)\s+(?=\d{1,2}\s*[-–—])/g, "$1\n");
  const imgRegex = /!\[([^\]]*)\]\((data:image\/[^)]+|https?:\/\/[^)]+)\)/g;
  const parts: string[] = [];
  let last = 0;
  let match: RegExpExecArray | null;

  const pushText = (chunk: string) => {
    chunk.split("\n").forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      parts.push(`<p>${linkify(escapeHtml(line))}</p>`);
    });
  };

  while ((match = imgRegex.exec(text)) !== null) {
    if (match.index > last) pushText(text.slice(last, match.index));
    parts.push(`<p><img src="${match[2]}" alt="${escapeHtml(match[1] || "image")}"></p>`);
    last = match.index + match[0].length;
  }
  if (last < text.length) pushText(text.slice(last));
  return parts.join("");
};

/** Any stored description/comment → safe HTML ready for dangerouslySetInnerHTML. */
export const toSafeHtml = (value?: string | null): string => {
  if (!value || !value.trim()) return "";
  return sanitizeHtml(isHtmlContent(value) ? value : legacyTextToHtml(value));
};

// http(s) links, www. links, and bare domains such as drive.google.com/file
const LINK_IN_TEXT = /(?:https?:\/\/|www\.)[^\s<>"'،؛]+|(?<![@\w.-])(?:[a-z0-9-]+\.)+(?:com|net|org|io|co|app|dev|me|sa|eg|ae|info|store|shop|site|online)(?![\w.-]*@)(?:\/[^\s<>"'،؛]*|(?![\w-]))/gi;

const trimLink = (raw: string) => {
  const link = raw.replace(/[.,;:!?؟]+$/, "");
  return link.includes("(") ? link : link.replace(/[)\]}]+$/, "");
};

const toHref = (link: string) => (/^https?:\/\//i.test(link) ? link : `https://${link}`);

/**
 * For reading views: turns links typed as plain text into real ones and puts a copy
 * button (`data-copy-link`) after each link. Takes HTML that is already sanitized.
 */
export const withReadableLinks = (safeHtml: string, copyLabel: string): string => {
  if (!safeHtml || typeof DOMParser === "undefined") return safeHtml;
  const doc = new DOMParser().parseFromString(`<body>${safeHtml}</body>`, "text/html");

  const textNodes: Text[] = [];
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (!node.parentElement?.closest("a, .mention")) textNodes.push(node);
  }
  textNodes.forEach((node) => {
    const text = node.data;
    const frag = doc.createDocumentFragment();
    let last = 0;
    for (const match of text.matchAll(LINK_IN_TEXT)) {
      const link = trimLink(match[0]);
      const a = doc.createElement("a");
      a.href = toHref(link);
      a.textContent = link;
      frag.append(text.slice(last, match.index), a);
      last = match.index + link.length;
    }
    if (last === 0) return;
    frag.append(text.slice(last));
    node.replaceWith(frag);
  });

  doc.body.querySelectorAll("a").forEach((a) => {
    // A link saved without https:// loses its href in the sanitizer: recover it from its text
    if (!a.hasAttribute("href")) {
      const text = (a.textContent || "").trim();
      if (text.match(LINK_IN_TEXT)?.[0] !== text) return;
      a.href = toHref(text);
    }
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    const copy = doc.createElement("button");
    copy.type = "button";
    copy.className = "copy-link";
    copy.setAttribute("data-copy-link", a.getAttribute("href") || "");
    copy.title = copyLabel;
    copy.setAttribute("aria-label", copyLabel);
    a.after(copy);
  });
  return doc.body.innerHTML;
};

/** Plain-text preview for cards, lists and search (images become a placeholder). */
export const richTextToPlain = (value?: string | null, imagePlaceholder = ""): string => {
  if (!value) return "";
  if (!isHtmlContent(value)) {
    return value
      .replace(/!\[[^\]]*\]\((?:data:image\/[^)]+|https?:\/\/[^)]+)\)/g, imagePlaceholder ? ` ${imagePlaceholder} ` : " ")
      .replace(/\s+/g, " ")
      .trim();
  }
  if (typeof DOMParser === "undefined") return value.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const doc = new DOMParser().parseFromString(`<body>${value}</body>`, "text/html");
  if (imagePlaceholder) {
    doc.body.querySelectorAll("img").forEach((img) => img.replaceWith(doc.createTextNode(` ${imagePlaceholder} `)));
  }
  doc.body.querySelectorAll("p, div, li, h1, h2, h3, h4, br, blockquote").forEach((el) => {
    el.appendChild(doc.createTextNode(" "));
  });
  return (doc.body.textContent || "").replace(/\s+/g, " ").trim();
};

/** True if the editor produced nothing meaningful (only empty paragraphs / <br>). */
export const isRichTextEmpty = (html?: string | null): boolean => {
  if (!html) return true;
  if (/<img\s/i.test(html)) return false;
  return richTextToPlain(html).length === 0;
};

/** User ids mentioned with the @ picker inside rich HTML. */
export const extractMentionIds = (html?: string | null): string[] => {
  if (!html) return [];
  const ids = new Set<string>();
  const re = /data-user-id="([a-f0-9]{24})"/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) ids.add(m[1]);
  return Array.from(ids);
};

/**
 * Reads an image file, downsizes it and returns a data URL.
 * Keeps the database small: covers/description images are stored inline.
 */
export const readImageAsDataUrl = (file: File, maxSize = 1600, quality = 0.85): Promise<string> =>
  new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) {
      reject(new Error("Not an image"));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const dataUrl = reader.result as string;
      // GIFs would lose animation when re-encoded; keep them as-is
      if (file.type === "image/gif") {
        resolve(dataUrl);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        if (scale === 1 && file.size < 400 * 1024) {
          resolve(dataUrl);
          return;
        }
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const isPng = file.type === "image/png";
        resolve(canvas.toDataURL(isPng ? "image/png" : "image/jpeg", quality));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
