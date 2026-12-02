import React, { useEffect, useRef, useState } from "react";
import { Check, Loader2, X } from "lucide-react";

interface InlineRenameInputProps {
  initialValue: string;
  onSave: (value: string) => Promise<unknown> | void;
  onCancel: () => void;
  minLength?: number;
  maxLength?: number;
  className?: string;
  inputClassName?: string;
  saveLabel: string;
  cancelLabel: string;
}

/** Small "rename in place" box: Enter saves, Escape cancels, clicking away cancels. */
export const InlineRenameInput: React.FC<InlineRenameInputProps> = ({
  initialValue,
  onSave,
  onCancel,
  minLength = 2,
  maxLength = 50,
  className = "",
  inputClassName = "",
  saveLabel,
  cancelLabel,
}) => {
  const [value, setValue] = useState(initialValue);
  const [saving, setSaving] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!saving && !rootRef.current?.contains(e.target as Node)) onCancel();
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [onCancel, saving]);

  const trimmed = value.trim();
  const isValid = trimmed.length >= minLength && trimmed.length <= maxLength;

  const save = async () => {
    if (!isValid || saving) return;
    if (trimmed === initialValue.trim()) {
      onCancel();
      return;
    }
    setSaving(true);
    try {
      await onSave(trimmed);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div ref={rootRef} className={`flex items-center gap-1 min-w-0 ${className}`} onClick={(e) => e.stopPropagation()}>
      <input
        ref={inputRef}
        value={value}
        maxLength={maxLength}
        disabled={saving}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            save();
          }
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onCancel();
          }
        }}
        className={`min-w-0 flex-1 rounded-lg border border-[#b57ede]/60 bg-white dark:bg-black/60 px-2 py-1 text-zinc-900 dark:text-white outline-none focus:ring-2 focus:ring-[#b57ede]/30 ${inputClassName}`}
      />
      <button
        type="button"
        onClick={save}
        disabled={!isValid || saving}
        title={saveLabel}
        className="h-7 w-7 shrink-0 inline-flex items-center justify-center rounded-lg bg-[#b57ede] hover:bg-[#c89bea] disabled:opacity-40 text-black cursor-pointer"
      >
        {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
      </button>
      <button
        type="button"
        onClick={onCancel}
        disabled={saving}
        title={cancelLabel}
        className="h-7 w-7 shrink-0 inline-flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
