import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { Bot, Check, CircleSlash, Eye, History, ListChecks, Loader2, LogOut, ShieldCheck, Users, Building2, Link2Off } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { api } from "../../services/api";
import { useAuth } from "../../contexts/AuthContext";
import { AuthShell, AuthCard, AuthHeading, AuthButton, AuthAlert } from "./AuthShell";

interface ConnectRequestInfo {
  clientName: string;
  redirectHost: string;
  user: { fullName?: string; email?: string };
  allowed: boolean;
}

type Phase = "loading" | "ready" | "expired" | "redirecting";

type ApiError = { response?: { status?: number; data?: { error?: { message?: string }; message?: string } } };
const asApiError = (err: unknown): ApiError => (typeof err === "object" && err !== null ? (err as ApiError) : {});
const apiMessage = (err: unknown): string | undefined => asApiError(err).response?.data?.error?.message || asApiError(err).response?.data?.message;

/**
 * Opened by Claude when someone adds the Arab Pro connector: they are already signed in here
 * (ProtectedRoute sends them through the login page first), so this only asks "allow Claude to read?".
 */
export const ConnectClaude: React.FC = () => {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const tr = (ar: string, en: string) => (isAr ? ar : en);
  const [params] = useSearchParams();
  const requestId = params.get("request") || "";
  const navigate = useNavigate();
  const { logout } = useAuth();

  const [phase, setPhase] = useState<Phase>(requestId ? "loading" : "expired");
  const [info, setInfo] = useState<ConnectRequestInfo | null>(null);
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!requestId) return;
    let cancelled = false;
    api
      .get(`/mcp-connect/requests/${encodeURIComponent(requestId)}`)
      .then((res) => {
        if (cancelled) return;
        setInfo(res.data.data);
        setPhase("ready");
      })
      .catch(() => {
        if (!cancelled) setPhase("expired");
      });
    return () => {
      cancelled = true;
    };
  }, [requestId]);

  const decide = async (choice: "approve" | "deny") => {
    setBusy(choice);
    setError(null);
    try {
      const res = await api.post(`/mcp-connect/requests/${encodeURIComponent(requestId)}/${choice}`);
      setPhase("redirecting");
      window.location.assign(res.data.data.redirectUrl);
    } catch (err: unknown) {
      setBusy(null);
      const status = asApiError(err).response?.status;
      if (status === 404) {
        setPhase("expired");
        return;
      }
      setError(
        status === 403
          ? tr("حسابك مو مسموح له يربط Claude. اطلب من مدير النظام يفعّله لك.", apiMessage(err) || "Your account is not allowed to connect Claude.")
          : tr("صار خطأ، جرّب مرة ثانية.", apiMessage(err) || "Something went wrong. Try again.")
      );
    }
  };

  const switchAccount = async () => {
    await logout();
    navigate(`/login?next=${encodeURIComponent(`/connect/claude?request=${requestId}`)}`, { replace: true });
  };

  const can: Array<{ icon: LucideIcon; text: string }> = [
    { icon: ListChecks, text: tr("يقرأ المهام وحالة كل مهمة ومواعيدها", "Read tasks, their status and dates") },
    { icon: History, text: tr("يقرأ سجل التعديلات: مين عدّل أو حذف ومتى", "Read the change log: who edited or deleted, and when") },
    { icon: Building2, text: tr("يقرأ العملاء وخدماتهم", "Read clients and their services") },
    { icon: Users, text: tr("يقرأ الموظفين وحجم شغلهم", "Read employees and their workload") },
  ];

  return (
    <AuthShell>
      <AuthCard>
        {phase === "loading" && (
          <div className="flex flex-col items-center gap-3 py-16 text-sm text-zinc-400">
            <Loader2 className="h-7 w-7 animate-spin text-[#b57ede]" />
            {tr("لحظة...", "One moment...")}
          </div>
        )}

        {phase === "expired" && (
          <div className="py-6 text-center">
            <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04]">
              <Link2Off className="h-6 w-6 text-zinc-400" />
            </div>
            <h2 className="text-xl font-bold text-white">{tr("الرابط انتهى", "This link has expired")}</h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">
              {tr(
                "ارجع لـ Claude واضغط Connect مرة ثانية عشان يبدأ الربط من جديد.",
                "Go back to Claude and press Connect again to start over."
              )}
            </p>
          </div>
        )}

        {phase === "redirecting" && (
          <div className="flex flex-col items-center gap-3 py-16 text-sm text-zinc-300">
            <Loader2 className="h-7 w-7 animate-spin text-[#b57ede]" />
            {tr("جاري الرجوع لـ Claude...", "Taking you back to Claude...")}
          </div>
        )}

        {phase === "ready" && info && (
          <>
            <AuthHeading
              title={tr(`ربط ${info.clientName} بعرب برو`, `Connect ${info.clientName} to Arab Pro`)}
              subtitle={tr("عشان يطلع لك تقارير عن الشغل", "So it can write reports about your work")}
            />

            <motion.div
              className="mb-5 flex items-center justify-center gap-3"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.5, delay: 0.3 }}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#b57ede]/30 bg-[#b57ede]/10">
                <Bot className="h-6 w-6 text-[#d8b4fe]" />
              </div>
              <div className="flex gap-1">
                {[0, 1, 2].map((i) => (
                  <motion.span
                    key={i}
                    className="h-1.5 w-1.5 rounded-full bg-[#b57ede]"
                    animate={{ opacity: [0.25, 1, 0.25] }}
                    transition={{ duration: 1.4, repeat: Infinity, delay: i * 0.2 }}
                  />
                ))}
              </div>
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#c6ff00]/25 bg-[#c6ff00]/[0.06]">
                <ShieldCheck className="h-6 w-6 text-[#c6ff00]" />
              </div>
            </motion.div>

            {info.allowed ? (
              <div className="space-y-5">
                <div className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4">
                  <p className="mb-3 text-xs font-semibold text-zinc-400">
                    {tr(`${info.clientName} يقدر:`, `${info.clientName} will be able to:`)}
                  </p>
                  <ul className="space-y-2.5">
                    {can.map((c) => (
                      <li key={c.text} className="flex items-center gap-2.5 text-sm text-zinc-200">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#b57ede]/15">
                          <c.icon className="h-3.5 w-3.5 text-[#d8b4fe]" />
                        </span>
                        {c.text}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-[#c6ff00]/20 bg-[#c6ff00]/[0.05] px-3 py-2.5 text-xs font-semibold text-[#e4ff99]">
                    <Eye className="h-4 w-4 shrink-0" />
                    {tr("قراءة بس: ما يقدر يعدّل أو يحذف أي شي", "Read only: it cannot change or delete anything")}
                  </div>
                  <p className="mt-3 text-[11px] leading-relaxed text-zinc-500">
                    {tr(
                      "يشوف نفس اللي تشوفه أنت في المنصة بالضبط، والمدير يقدر يفصل الربط في أي وقت.",
                      "It sees exactly what you can see on the platform, and an admin can disconnect it at any time."
                    )}
                  </p>
                </div>

                <AuthAlert message={error} />

                <AuthButton type="button" loading={busy === "approve"} loadingText={tr("جاري الربط...", "Connecting...")} onClick={() => decide("approve")}>
                  {tr("اسمح", "Allow")}
                </AuthButton>
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => decide("deny")}
                  className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] text-sm font-semibold text-zinc-300 transition-colors hover:border-white/20 hover:text-white disabled:opacity-60"
                >
                  {busy === "deny" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CircleSlash className="h-4 w-4" />}
                  {tr("لا، ارفض", "No, deny")}
                </button>
              </div>
            ) : (
              <div className="space-y-4 text-center">
                <AuthAlert
                  message={tr(
                    "حسابك مو مسموح له يربط Claude. اطلب من مدير النظام يفعّله لك من لوحة المشرف ← ربط Claude.",
                    "Your account is not allowed to connect Claude. Ask a system admin to turn it on in Admin → Claude connection."
                  )}
                />
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => decide("deny")}
                  className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] text-sm font-semibold text-zinc-300 transition-colors hover:border-white/20 hover:text-white disabled:opacity-60"
                >
                  {busy === "deny" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                  {tr("رجوع لـ Claude", "Back to Claude")}
                </button>
              </div>
            )}

            <div className="mt-7 flex items-center justify-between gap-3 border-t border-white/[0.07] pt-5 text-xs text-zinc-500">
              <span className="min-w-0 truncate">
                {tr("داخل باسم", "Signed in as")} <span className="font-semibold text-zinc-300">{info.user.fullName || info.user.email}</span>
              </span>
              <button
                type="button"
                onClick={switchAccount}
                className="flex shrink-0 cursor-pointer items-center gap-1.5 font-semibold text-[#d8b4fe] transition-colors hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                {tr("حساب ثاني", "Other account")}
              </button>
            </div>
          </>
        )}
      </AuthCard>
    </AuthShell>
  );
};
