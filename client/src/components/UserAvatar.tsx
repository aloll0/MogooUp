import React from "react";

/**
 * One avatar component for the whole app.
 * People without a real photo get coloured initials instead of the identical
 * default robot image, so a row of members is actually tellable apart.
 */

const PALETTE = [
  ["#7c3aed", "#ede9fe"],
  ["#db2777", "#fce7f3"],
  ["#0891b2", "#cffafe"],
  ["#059669", "#d1fae5"],
  ["#d97706", "#fef3c7"],
  ["#2563eb", "#dbeafe"],
  ["#dc2626", "#fee2e2"],
  ["#4f46e5", "#e0e7ff"],
  ["#0d9488", "#ccfbf1"],
  ["#c026d3", "#fae8ff"],
];

const hashString = (value: string) => {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash << 5) - hash + value.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
};

export const getInitials = (name?: string | null) => {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
};

/** A stored avatar only counts as a real photo if it's not the shared default robot. */
export const hasRealAvatar = (url?: string | null) => {
  if (!url) return false;
  if (/dicebear\.com/i.test(url) && !/seed=/i.test(url)) return false;
  return true;
};

export const avatarColors = (seed?: string | null) => {
  const [fg, bg] = PALETTE[hashString(seed || "?") % PALETTE.length];
  return { fg, bg };
};

const SIZE_CLASSES: Record<string, string> = {
  xs: "h-5 w-5 text-[9px]",
  sm: "h-7 w-7 text-[11px]",
  md: "h-9 w-9 text-xs",
  lg: "h-12 w-12 text-sm",
  xl: "h-20 w-20 text-2xl",
  "2xl": "h-28 w-28 text-3xl",
};

interface UserAvatarProps {
  name?: string | null;
  url?: string | null;
  /** Stable seed for the colour, usually the user id. Falls back to the name. */
  seed?: string | null;
  size?: keyof typeof SIZE_CLASSES;
  className?: string;
  ring?: boolean;
  title?: string;
}

export const UserAvatar: React.FC<UserAvatarProps> = ({ name, url, seed, size = "sm", className = "", ring = false, title }) => {
  const [failed, setFailed] = React.useState(false);
  const showImage = hasRealAvatar(url) && !failed;
  const { fg, bg } = avatarColors(seed || name);
  const ringClass = ring ? "ring-2 ring-white dark:ring-zinc-900" : "";

  if (showImage) {
    return (
      <img
        src={url as string}
        alt={name || "avatar"}
        title={title ?? name ?? undefined}
        onError={() => setFailed(true)}
        className={`${SIZE_CLASSES[size]} rounded-full object-cover bg-zinc-200 dark:bg-zinc-800 shrink-0 ${ringClass} ${className}`}
      />
    );
  }

  return (
    <span
      title={title ?? name ?? undefined}
      aria-label={name || "avatar"}
      style={{ backgroundColor: bg, color: fg }}
      className={`${SIZE_CLASSES[size]} rounded-full inline-flex items-center justify-center font-bold shrink-0 select-none leading-none ${ringClass} ${className}`}
    >
      {getInitials(name)}
    </span>
  );
};

interface AvatarStackProps {
  users: Array<{ _id?: string; fullName?: string; avatarUrl?: string }>;
  max?: number;
  size?: keyof typeof SIZE_CLASSES;
  onClickUser?: (userId: string) => void;
  className?: string;
}

/** Overlapping avatars with a "+N" counter. */
export const AvatarStack: React.FC<AvatarStackProps> = ({ users, max = 4, size = "sm", onClickUser, className = "" }) => {
  // One bad entry (an ID or a hole instead of a person) must never take the whole page down
  const people = (users || []).filter((u) => u && typeof u === "object");
  const visible = people.slice(0, max);
  const extra = people.length - visible.length;
  return (
    <div className={`flex items-center -space-x-2 rtl:space-x-reverse ${className}`}>
      {visible.map((u, idx) =>
        onClickUser && u._id ? (
          <button
            key={u._id || idx}
            type="button"
            onClick={() => onClickUser(u._id as string)}
            className="relative rounded-full transition-transform hover:-translate-y-0.5 hover:z-10 cursor-pointer"
            title={u.fullName}
          >
            <UserAvatar name={u.fullName} url={u.avatarUrl} seed={u._id} size={size} ring />
          </button>
        ) : (
          // Plain element so the stack can sit inside other clickable rows/cards
          <span key={u._id || idx} className="relative rounded-full" title={u.fullName}>
            <UserAvatar name={u.fullName} url={u.avatarUrl} seed={u._id} size={size} ring />
          </span>
        )
      )}
      {extra > 0 && (
        <span
          className={`${SIZE_CLASSES[size]} rounded-full inline-flex items-center justify-center font-bold bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 ring-2 ring-white dark:ring-zinc-900 shrink-0`}
          title={people.slice(max).map((u) => u.fullName).join("، ")}
        >
          +{extra}
        </span>
      )}
    </div>
  );
};
