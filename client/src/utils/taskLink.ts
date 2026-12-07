/** Public, shareable link for a task. Opening it checks access and offers to request it. */
export const taskShareUrl = (taskId: string): string => `${window.location.origin}/t/${taskId}`;

/** wa.me link that opens WhatsApp with the text pre-filled (the user picks the chat). */
export const whatsappShareUrl = (text: string): string => `https://wa.me/?text=${encodeURIComponent(text)}`;

export const copyToClipboard = async (text: string): Promise<boolean> => {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall back below
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
};

/**
 * Where to go after signing in. Only same-site paths are accepted, so a crafted
 * `?next=https://evil.example` can't send people elsewhere.
 */
export const safeNextPath = (next: string | null | undefined): string | null => {
  if (!next) return null;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return null;
  if (next.startsWith("/login") || next.startsWith("/register")) return null;
  return next;
};
