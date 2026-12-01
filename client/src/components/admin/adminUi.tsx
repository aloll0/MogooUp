import React from "react";
import { Loader2, Search, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Meta } from "./adminUtils";
import { UserAvatar } from "../UserAvatar";

/* ------------------------------------------------------------------ */
/* UI primitives                                                       */
/* ------------------------------------------------------------------ */

export const Card: React.FC<{ className?: string; children: React.ReactNode }> = ({ className = "", children }) => (
  <div className={`bg-white dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 rounded-2xl ${className}`}>{children}</div>
);

export const CardHeader: React.FC<{
  icon?: LucideIcon;
  iconClass?: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
}> = ({ icon: Icon, iconClass = "text-purple-600 dark:text-purple-400", title, subtitle, actions }) => (
  <div className="flex items-start justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-zinc-100 dark:border-zinc-800">
    <div className="flex items-start gap-2.5 min-w-0">
      {Icon && <Icon className={`h-4.5 w-4.5 mt-0.5 shrink-0 ${iconClass}`} />}
      <div className="min-w-0">
        <h3 className="text-sm font-bold text-zinc-900 dark:text-white leading-6">{title}</h3>
        {subtitle && <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{subtitle}</p>}
      </div>
    </div>
    {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
  </div>
);

export const Badge: React.FC<{ meta: Meta; isAr: boolean; className?: string }> = ({ meta, isAr, className = "" }) => (
  <span
    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold ring-1 ring-inset whitespace-nowrap ${meta.cls} ${className}`}
  >
    {isAr ? meta.ar : meta.en}
  </span>
);

export const Avatar: React.FC<{ src?: string; name?: string; size?: "sm" | "md" | "lg" | "xl"; className?: string }> = ({
  src,
  name,
  size = "md",
  className = "",
}) => {
  // Same avatar as the rest of the app: coloured initials when there is no real photo
  const mapped = size === "sm" ? "sm" : size === "md" ? "md" : size === "lg" ? "lg" : "xl";
  return <UserAvatar url={src} name={name} size={mapped} className={className} />;
};

export const StatCard: React.FC<{
  icon: LucideIcon;
  label: string;
  value: React.ReactNode;
  tone?: "purple" | "sky" | "indigo" | "emerald" | "amber" | "red" | "zinc";
  hint?: React.ReactNode;
  onClick?: () => void;
}> = ({ icon: Icon, label, value, tone = "purple", hint, onClick }) => {
  const toneCls: Record<string, string> = {
    purple: "bg-purple-500/10 text-purple-600 dark:text-purple-400",
    sky: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
    indigo: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
    emerald: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    amber: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    red: "bg-red-500/10 text-red-600 dark:text-red-400",
    zinc: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-300",
  };
  const content = (
    <>
      <div className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${toneCls[tone]}`}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0 text-start">
        <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 truncate">{label}</p>
        <p className="text-2xl font-bold text-zinc-900 dark:text-white leading-tight mt-0.5 tabular-nums">{value}</p>
        {hint && <p className="text-xs text-zinc-400 dark:text-zinc-500 mt-0.5 truncate">{hint}</p>}
      </div>
    </>
  );
  const base = "w-full bg-white dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 flex items-center gap-3";
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`${base} cursor-pointer transition-all hover:border-purple-400/60 dark:hover:border-purple-500/50 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-purple-500`}
      >
        {content}
      </button>
    );
  }
  return <div className={base}>{content}</div>;
};

export const LoadingState: React.FC<{ label?: string }> = ({ label }) => (
  <div className="flex flex-col items-center justify-center gap-3 py-16 text-zinc-500 dark:text-zinc-400">
    <Loader2 className="h-7 w-7 animate-spin text-purple-600 dark:text-purple-400" />
    {label && <p className="text-sm">{label}</p>}
  </div>
);

export const EmptyState: React.FC<{ icon: LucideIcon; title: string; hint?: string; action?: React.ReactNode }> = ({
  icon: Icon,
  title,
  hint,
  action,
}) => (
  <div className="flex flex-col items-center justify-center text-center gap-2 py-14 px-6">
    <div className="h-12 w-12 rounded-2xl bg-zinc-100 dark:bg-zinc-800/80 flex items-center justify-center mb-1">
      <Icon className="h-6 w-6 text-zinc-400" />
    </div>
    <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-200">{title}</p>
    {hint && <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-sm">{hint}</p>}
    {action && <div className="mt-2">{action}</div>}
  </div>
);

export const SearchInput: React.FC<{
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  className?: string;
}> = ({ value, onChange, placeholder, className = "" }) => (
  <div className={`relative ${className}`}>
    <Search className="h-4 w-4 text-zinc-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="w-full h-10 ps-9 pe-9 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-sm text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-hidden focus:ring-2 focus:ring-purple-500/25 focus:border-purple-500 transition-colors"
    />
    {value && (
      <button
        type="button"
        onClick={() => onChange("")}
        className="absolute end-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
        aria-label="Clear"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    )}
  </div>
);

export const SegmentedControl = <T extends string>({
  options,
  value,
  onChange,
  className = "",
}: {
  options: { id: T; label: string; count?: number }[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
}) => (
  <div
    className={`inline-flex items-center gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 max-w-full overflow-x-auto [scrollbar-width:none] ${className}`}
  >
    {options.map((opt) => {
      const active = opt.id === value;
      return (
        <button
          key={opt.id}
          type="button"
          onClick={() => onChange(opt.id)}
          className={`px-3 h-8 rounded-lg text-sm font-semibold whitespace-nowrap transition-all cursor-pointer inline-flex items-center gap-1.5 ${
            active
              ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs"
              : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
          }`}
        >
          <span>{opt.label}</span>
          {typeof opt.count === "number" && (
            <span
              className={`text-xs tabular-nums px-1.5 rounded-md ${
                active ? "bg-purple-500/15 text-purple-700 dark:text-purple-300" : "bg-zinc-200/70 dark:bg-zinc-800 text-zinc-500"
              }`}
            >
              {opt.count}
            </span>
          )}
        </button>
      );
    })}
  </div>
);

export const ProgressBar: React.FC<{ segments: { value: number; className: string; label?: string }[]; total: number; className?: string }> = ({
  segments,
  total,
  className = "",
}) => (
  <div className={`h-2 w-full rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden flex ${className}`}>
    {segments.map((s, i) => {
      const pct = total > 0 ? Math.min(100, Math.max(0, (s.value / total) * 100)) : 0;
      if (pct <= 0) return null;
      return <div key={i} className={`h-full ${s.className}`} style={{ width: `${pct}%` }} title={s.label} />;
    })}
  </div>
);
