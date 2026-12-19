import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { toSafeHtml, withReadableLinks } from "../../utils/richText";
import { copyToClipboard } from "../../utils/taskLink";
import { useToastStore } from "../../stores/useToastStore";

interface RichTextContentProps {
  /** Stored value: rich HTML or legacy plain text */
  value?: string | null;
  className?: string;
  onImageClick?: (src: string) => void;
  onMentionClick?: (userId: string) => void;
  /** Highlights mentions of this user id */
  currentUserId?: string;
}

/** Safe renderer for anything written with the RichTextEditor (and old plain-text descriptions). */
export const RichTextContent: React.FC<RichTextContentProps> = ({ value, className = "", onImageClick, onMentionClick, currentUserId }) => {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const html = useMemo(() => {
    const safe = withReadableLinks(toSafeHtml(value), isAr ? "نسخ الرابط" : "Copy link");
    if (!currentUserId) return safe;
    return safe.replace(
      new RegExp(`class="mention" data-user-id="${currentUserId}"`, "g"),
      `class="mention mention-me" data-user-id="${currentUserId}"`
    );
  }, [value, currentUserId, isAr]);

  const copyLink = async (link: string) => {
    const copied = await copyToClipboard(link);
    useToastStore.getState().addToast(
      copied ? (isAr ? "تم نسخ الرابط" : "Link copied") : (isAr ? "ما قدرنا ننسخ الرابط" : "Couldn't copy the link"),
      copied ? "success" : "error"
    );
  };

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.tagName === "IMG" && onImageClick) {
      e.stopPropagation();
      onImageClick((target as HTMLImageElement).src);
      return;
    }
    const copyButton = target.closest?.("[data-copy-link]");
    if (copyButton) {
      e.preventDefault();
      e.stopPropagation();
      void copyLink(copyButton.getAttribute("data-copy-link") || "");
      return;
    }
    const mention = target.closest?.(".mention") as HTMLElement | null;
    if (mention && onMentionClick) {
      e.stopPropagation();
      const id = mention.getAttribute("data-user-id");
      if (id) onMentionClick(id);
      return;
    }
    if (target.closest?.("a")) {
      e.stopPropagation();
    }
  };

  // Double-clicking the description opens the editor; on a link it should only select it
  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest?.("a, [data-copy-link]")) e.stopPropagation();
  };

  return (
    <div
      className={`rich-content ${className}`}
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};
