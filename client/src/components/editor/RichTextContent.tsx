import React, { useMemo } from "react";
import { toSafeHtml } from "../../utils/richText";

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
  const html = useMemo(() => {
    const safe = toSafeHtml(value);
    if (!currentUserId) return safe;
    return safe.replace(
      new RegExp(`class="mention" data-user-id="${currentUserId}"`, "g"),
      `class="mention mention-me" data-user-id="${currentUserId}"`
    );
  }, [value, currentUserId]);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.tagName === "IMG" && onImageClick) {
      e.stopPropagation();
      onImageClick((target as HTMLImageElement).src);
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

  return <div className={`rich-content ${className}`} onClick={handleClick} dangerouslySetInnerHTML={{ __html: html }} />;
};
