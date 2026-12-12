import React, { useRef } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { motion, AnimatePresence } from "framer-motion";
import { Globe, LayoutGrid, FileBarChart2, Sparkles, Timer, AlertCircle, ArrowLeft, ArrowRight, Loader2 } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { NesrEagle } from "../../components/brand/NesrEagle";
import arabProLogo from "../../assets/arabpro_logo.png";

const EASE = [0.2, 0.8, 0.2, 1] as const;

const useLang = () => {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  return { i18n, isAr, tr: (ar: string, en: string) => (isAr ? ar : en) };
};

/** Full-screen sign-in layout: moving aurora, brand panel with the Nesr seal, and the form side. */
export const AuthShell: React.FC<{ children: React.ReactNode; topLink?: { to: string; label: string } }> = ({ children, topLink }) => {
  const { i18n, isAr, tr } = useLang();
  const features: Array<{ icon: LucideIcon; label: string }> = [
    { icon: LayoutGrid, label: tr("مساحة لكل فريق", "A space for every team") },
    { icon: FileBarChart2, label: tr("تقارير PDF جاهزة", "Ready-made PDF reports") },
    { icon: Sparkles, label: tr("نسر، مساعدك الذكي", "Nesr, your AI assistant") },
    { icon: Timer, label: tr("تتبّع الوقت", "Time tracking") },
  ];

  return (
    <div className="relative min-h-screen w-full overflow-x-clip bg-[#050308] font-sans text-white selection:bg-[#b57ede]/35 selection:text-white">
      {/* Background: drifting aurora, fine grid, vignette (clipped so it never scrolls the page) */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="auth-blob-1 absolute -top-48 start-[-12%] h-[640px] w-[640px] rounded-full bg-[#843ec0]/30 blur-[140px]" />
        <div className="auth-blob-2 absolute bottom-[-22%] end-[-8%] h-[580px] w-[580px] rounded-full bg-[#b57ede]/20 blur-[150px]" />
        <div className="auth-blob-3 absolute top-[28%] start-[42%] h-[320px] w-[320px] rounded-full bg-[#c6ff00]/[0.05] blur-[120px]" />
        <div className="auth-grid absolute inset-0" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_35%,rgba(0,0,0,0.85)_100%)]" />
      </div>

      <div className="relative z-10 grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
        {/* Brand panel */}
        <aside className="relative hidden flex-col justify-between p-12 lg:flex xl:p-16">
          <motion.img
            src={arabProLogo}
            alt={tr("عرب برو", "Arab Pro")}
            className="h-11 w-auto self-start object-contain"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: EASE }}
          />

          <div className="max-w-xl">
            <NesrEagle width={560} className="-ms-16 -my-6" />
            <motion.h1
              className="mt-2 text-4xl font-bold leading-[1.2] tracking-tight xl:text-[3.1rem]"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.9, delay: 0.35, ease: EASE }}
            >
              <span className="bg-gradient-to-b from-white to-white/75 bg-clip-text text-transparent">{tr("شغل فريقك كله،", "Your team's work,")}</span>
              <br />
              <span className="bg-gradient-to-l from-[#c6ff00] via-[#d8b4fe] to-[#b57ede] bg-clip-text text-transparent rtl:bg-gradient-to-r">
                {tr("تحت عين النسر.", "under the eagle's eye.")}
              </span>
            </motion.h1>
            <motion.p
              className="mt-5 max-w-md text-base leading-relaxed text-zinc-400 xl:text-lg"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 1, delay: 0.55 }}
            >
              {tr(
                "مهام ومساحات وتقارير، ومعها نسر مساعدك الذكي، في منصة وحدة سريعة وأنيقة.",
                "Tasks, spaces and reports, with Nesr your AI assistant, in one fast and elegant platform."
              )}
            </motion.p>
            <ul className="mt-8 flex flex-wrap gap-2.5">
              {features.map((f, i) => (
                <motion.li
                  key={f.label}
                  className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 text-xs text-zinc-300 backdrop-blur-sm"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.6, delay: 0.7 + i * 0.08, ease: EASE }}
                >
                  <f.icon className="h-3.5 w-3.5 text-[#b57ede]" />
                  {f.label}
                </motion.li>
              ))}
            </ul>
          </div>

          <motion.div
            className="flex items-center gap-3 text-xs text-zinc-500"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 1 }}
          >
            <span className="h-px w-10 bg-gradient-to-l from-[#b57ede]/60 to-transparent rtl:bg-gradient-to-r" />
            © {new Date().getFullYear()} {tr("عرب برو", "Arab Pro")}
          </motion.div>

          <div className="absolute inset-y-12 end-0 w-px bg-gradient-to-b from-transparent via-[#b57ede]/25 to-transparent" />
        </aside>

        {/* Form side */}
        <main className="relative flex min-h-screen flex-col items-center justify-center px-5 pb-12 pt-24 sm:px-10">
          <div className="absolute inset-x-5 top-5 flex items-center justify-between sm:inset-x-8 sm:top-7">
            <img src={arabProLogo} alt={tr("عرب برو", "Arab Pro")} className="h-8 w-auto object-contain lg:invisible" />
            <div className="flex items-center gap-2">
              {topLink && (
                <Link
                  to={topLink.to}
                  className="rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 text-xs font-semibold text-zinc-300 transition-colors hover:border-[#b57ede]/40 hover:text-white"
                >
                  {topLink.label}
                </Link>
              )}
              <button
                type="button"
                onClick={() => i18n.changeLanguage(isAr ? "en" : "ar")}
                className="flex cursor-pointer items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 text-xs font-semibold text-zinc-300 transition-colors hover:border-[#b57ede]/40 hover:text-white"
              >
                <Globe className="h-3.5 w-3.5 text-[#b57ede]" />
                {isAr ? "English" : "العربية"}
              </button>
            </div>
          </div>
          {children}
        </main>
      </div>
    </div>
  );
};

/** Glass card whose border lights up where the mouse is. */
export const AuthCard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const ref = useRef<HTMLDivElement>(null);
  const onMove = (e: React.MouseEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - r.left}px`);
    el.style.setProperty("--my", `${e.clientY - r.top}px`);
  };
  return (
    <motion.div
      ref={ref}
      onMouseMove={onMove}
      className="group relative w-full max-w-[440px] rounded-[28px] p-px"
      initial={{ opacity: 0, y: 26, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.8, delay: 0.15, ease: EASE }}
    >
      <div className="absolute inset-0 rounded-[28px] bg-gradient-to-b from-white/[0.16] via-white/[0.05] to-white/[0.02]" />
      <div
        className="pointer-events-none absolute inset-0 rounded-[28px] opacity-0 transition-opacity duration-500 group-hover:opacity-100"
        style={{ background: "radial-gradient(420px circle at var(--mx, 50%) var(--my, 0px), rgba(181,126,222,0.6), transparent 45%)" }}
      />
      <div className="relative overflow-hidden rounded-[27px] bg-[#0a0612]/85 px-6 py-9 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.9)] backdrop-blur-2xl sm:px-10 sm:py-11">
        <div
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
          style={{ background: "radial-gradient(520px circle at var(--mx, 50%) var(--my, 0px), rgba(181,126,222,0.08), transparent 40%)" }}
        />
        <div className="relative">{children}</div>
      </div>
    </motion.div>
  );
};

/** Heading block of a card; on phones the Nesr seal sits on top (the brand panel is hidden there). */
export const AuthHeading: React.FC<{ title: string; subtitle?: React.ReactNode }> = ({ title, subtitle }) => (
  <div className="mb-8 text-center">
    <div className="mb-5 flex justify-center lg:hidden">
      <NesrEagle width={320} className="-my-4" />
    </div>
    <h2 className="text-[1.7rem] font-bold leading-tight tracking-tight text-white sm:text-3xl">{title}</h2>
    {subtitle && <p className="mt-2 text-sm text-zinc-400">{subtitle}</p>}
  </div>
);

type AuthFieldProps = React.ComponentProps<"input"> & {
  label: string;
  icon: LucideIcon;
  error?: string;
  trailing?: React.ReactNode;
};

/** Labelled input with an icon; works with react-hook-form's register() (ref is a prop in React 19). */
export const AuthField: React.FC<AuthFieldProps> = ({ label, icon: Icon, error, trailing, id, className = "", ...inputProps }) => (
  <div className="space-y-1.5">
    <label htmlFor={id} className="block text-xs font-semibold text-zinc-300">
      {label}
    </label>
    <div className="group relative">
      <Icon
        className={`pointer-events-none absolute start-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 transition-colors ${
          error ? "text-red-400/80" : "text-zinc-500 group-focus-within:text-[#d8b4fe]"
        }`}
      />
      <input
        id={id}
        aria-invalid={!!error}
        className={`h-12 w-full rounded-xl border bg-white/[0.035] ps-11 text-[15px] text-white outline-none transition-all placeholder:text-zinc-600 hover:border-white/20 focus:bg-white/[0.06] focus:ring-4 disabled:opacity-60 ${
          trailing ? "pe-11" : "pe-4"
        } ${
          error ? "border-red-400/60 focus:border-red-400/80 focus:ring-red-500/15" : "border-white/10 focus:border-[#b57ede]/70 focus:ring-[#b57ede]/15"
        } ${className}`}
        {...inputProps}
      />
      {trailing && <div className="absolute inset-y-0 end-0 flex items-center pe-2">{trailing}</div>}
    </div>
    <AnimatePresence initial={false}>
      {error && (
        <motion.p
          className="ps-1 text-xs font-medium text-red-400"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
        >
          {error}
        </motion.p>
      )}
    </AnimatePresence>
  </div>
);

/** Show/hide button for password fields. */
export const PasswordToggle: React.FC<{ shown: boolean; onToggle: () => void; children: React.ReactNode; label: string }> = ({ onToggle, children, label }) => (
  <button
    type="button"
    onClick={onToggle}
    aria-label={label}
    title={label}
    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-white/5 hover:text-[#d8b4fe]"
  >
    {children}
  </button>
);

/** Gradient primary button with a shine on hover and a forward arrow. */
export const AuthButton: React.FC<{ loading?: boolean; loadingText: string; children: React.ReactNode; type?: "submit" | "button"; onClick?: () => void }> = ({
  loading,
  loadingText,
  children,
  type = "submit",
  onClick,
}) => {
  const { isAr } = useLang();
  const Arrow = isAr ? ArrowLeft : ArrowRight;
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={loading}
      className="auth-btn group relative h-12 w-full cursor-pointer overflow-hidden rounded-xl bg-[linear-gradient(110deg,#7c3aed,#b57ede_45%,#e9d5ff_70%,#b57ede)] bg-[length:220%_100%] bg-[position:0%_0] text-[15px] font-bold text-[#14061f] shadow-[0_12px_32px_-10px_rgba(181,126,222,0.75)] transition-[background-position,box-shadow,transform] duration-500 hover:bg-[position:100%_0] hover:shadow-[0_16px_44px_-10px_rgba(181,126,222,0.95)] active:scale-[0.985] disabled:cursor-wait disabled:opacity-70"
    >
      <span className="relative z-10 flex items-center justify-center gap-2">
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            {loadingText}
          </>
        ) : (
          <>
            {children}
            <Arrow className={`h-4 w-4 transition-transform duration-300 ${isAr ? "group-hover:-translate-x-1" : "group-hover:translate-x-1"}`} />
          </>
        )}
      </span>
    </button>
  );
};

/** Error banner inside the card. */
export const AuthAlert: React.FC<{ message: string | null }> = ({ message }) => (
  <AnimatePresence>
    {message && (
      <motion.div
        role="alert"
        className="flex items-start gap-2.5 rounded-xl border border-red-400/30 bg-red-500/10 px-3.5 py-3 text-sm text-red-200"
        initial={{ opacity: 0, y: -8, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -8 }}
      >
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
        <span>{message}</span>
      </motion.div>
    )}
  </AnimatePresence>
);

/** "New here? Create an account" style line under the form. */
export const AuthSwitch: React.FC<{ question: string; to: string; label: string }> = ({ question, to, label }) => (
  <div className="mt-8 border-t border-white/[0.07] pt-6 text-center text-sm text-zinc-400">
    {question}{" "}
    <Link to={to} className="font-semibold text-[#d8b4fe] transition-colors hover:text-white">
      {label}
    </Link>
  </div>
);
