import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AtSign, Check, UserPlus, X } from "lucide-react";
import { UserAvatar } from "./UserAvatar";
import type { MentionCandidate } from "./editor/RichTextEditor";

interface AssigneePickerProps {
  members: MentionCandidate[];
  value: string[];
  onChange: (ids: string[]) => void;
  currentUserId?: string;
  placeholder?: string;
  /** People who'd need extra access to see this task get a small "outside the space" tag */
  isOutside?: (userId: string) => boolean;
  /** Asked before someone is added (e.g. to approve access). Return false to cancel. */
  onBeforeAdd?: (member: MentionCandidate) => boolean | Promise<boolean>;
}

/**
 * "Who is this task for?" — type a name (with or without @) and pick people.
 * Selected people show as chips; Backspace on an empty box removes the last one.
 */
export const AssigneePicker: React.FC<AssigneePickerProps> = ({ members, value, onChange, currentUserId, placeholder, isOutside, onBeforeAdd }) => {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const tr = (ar: string, en: string) => (isAr ? ar : en);

  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  // The latest selection, for adds that finish after an approval dialog
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  const selected = value.map((id) => members.find((m) => m._id === id)).filter(Boolean) as MentionCandidate[];
  const q = query.replace(/^@/, "").trim().toLowerCase();
  const options = useMemo(
    () =>
      members
        .filter((m) => !value.includes(m._id))
        .filter((m) => !q || `${m.fullName} ${m.email || ""} ${m.jobTitle || ""}`.toLowerCase().includes(q)),
    [members, value, q]
  );

  useEffect(() => setHighlight(0), [q, open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const add = async (id: string) => {
    if (valueRef.current.includes(id)) return;
    const member = members.find((m) => m._id === id);
    if (member && onBeforeAdd) {
      setOpen(false);
      const ok = await onBeforeAdd(member);
      if (!ok) {
        inputRef.current?.focus();
        return;
      }
    }
    if (!valueRef.current.includes(id)) {
      const next = [...valueRef.current, id];
      valueRef.current = next;
      onChange(next);
    }
    setQuery("");
    inputRef.current?.focus();
  };
  const remove = (id: string) => onChange(value.filter((v) => v !== id));

  const canAssignSelf = !!currentUserId && members.some((m) => m._id === currentUserId) && !value.includes(currentUserId);

  return (
    <div ref={rootRef} className="relative">
      <div
        onClick={() => {
          inputRef.current?.focus();
          setOpen(true);
        }}
        className={`flex flex-wrap items-center gap-1.5 min-h-12 rounded-xl border bg-black/60 px-2.5 py-2 cursor-text transition-all ${
          open ? "border-[#b57ede] ring-2 ring-[#b57ede]/30" : "border-[#2d184a]"
        }`}
      >
        {selected.map((m) => (
          <span key={m._id} className="inline-flex items-center gap-1.5 ps-1 pe-1.5 py-0.5 rounded-full bg-[#b57ede]/15 border border-[#b57ede]/30 text-white">
            <UserAvatar name={m.fullName} url={m.avatarUrl} seed={m._id} size="xs" />
            <span className="text-xs font-semibold max-w-36 truncate">{m.fullName}</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                remove(m._id);
              }}
              className="text-zinc-400 hover:text-red-400 cursor-pointer"
              title={tr("إزالة", "Remove")}
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        <div className="flex items-center gap-1 flex-1 min-w-36">
          {selected.length === 0 && <AtSign className="h-4 w-4 text-zinc-600 shrink-0" />}
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setOpen(true);
                setHighlight((h) => Math.min(h + 1, Math.max(options.length - 1, 0)));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setHighlight((h) => Math.max(h - 1, 0));
              } else if (e.key === "Enter") {
                // Never submit the whole form from this box
                e.preventDefault();
                if (open && options[highlight]) void add(options[highlight]._id);
              } else if (e.key === "Backspace" && !query && value.length > 0) {
                remove(value[value.length - 1]);
              } else if (e.key === "Escape" && open) {
                e.stopPropagation();
                setOpen(false);
              }
            }}
            placeholder={selected.length === 0 ? placeholder || tr("اكتب @ أو اسم الشخص...", "Type @ or a name...") : ""}
            className="flex-1 min-w-0 bg-transparent py-1 text-sm text-white placeholder:text-zinc-600 outline-none"
          />
        </div>
      </div>

      {canAssignSelf && (
        <button
          type="button"
          onClick={() => void add(currentUserId!)}
          className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-[#b57ede] hover:text-white cursor-pointer"
        >
          <UserPlus className="h-3.5 w-3.5" />
          {tr("إسناد لي", "Assign to me")}
        </button>
      )}

      {open && (
        <div className="absolute z-30 inset-x-0 top-full mt-1.5 rounded-xl border border-[#2d184a] bg-[#120a1f] shadow-2xl p-1 max-h-60 overflow-y-auto">
          {options.length === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-4">
              {members.length === 0 ? tr("لا يوجد أعضاء في مساحة العمل", "No workspace members") : tr("لا يوجد عضو مطابق", "No matching member")}
            </p>
          ) : (
            options.map((m, idx) => (
              <button
                key={m._id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                ref={idx === highlight ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
                onMouseEnter={() => setHighlight(idx)}
                onClick={() => void add(m._id)}
                className={`w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg text-start cursor-pointer ${idx === highlight ? "bg-[#b57ede]/15" : "hover:bg-white/5"}`}
              >
                <UserAvatar name={m.fullName} url={m.avatarUrl} seed={m._id} size="sm" />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold text-white truncate">
                    {m.fullName}
                    {m._id === currentUserId && <span className="text-xs text-zinc-500 font-normal"> ({tr("أنت", "you")})</span>}
                  </span>
                  <span className="block text-[11px] text-zinc-500 truncate">{m.jobTitle || m.email}</span>
                </span>
                {isOutside?.(m._id) && (
                  <span className="shrink-0 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400">
                    {tr("خارج المساحة", "Outside space")}
                  </span>
                )}
                {idx === highlight && <Check className="h-4 w-4 text-[#b57ede] shrink-0" />}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
};
