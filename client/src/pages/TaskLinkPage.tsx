import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Loader2, Lock, Clock, Ban, SearchX, Send, RefreshCw, LogOut, Home, Building2, Layers, Globe } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { taskflowService } from "../services/taskflowService";
import type { TaskLinkAccess } from "../services/taskflowService";
import arabProLogo from "../assets/arabpro_logo.png";

type ViewState =
  | { kind: "loading" }
  | { kind: "notFound" }
  | { kind: "error"; message: string }
  | { kind: "access"; access: Exclude<TaskLinkAccess, { status: "granted" }> };

const POLL_MS = 15000;

/**
 * Landing page of a shared task link (/t/:taskId), e.g. sent over WhatsApp.
 * Signed-in people who can see the task go straight to it; everyone else can ask
 * the company's admins for access and gets in once a request is approved.
 */
export const TaskLinkPage: React.FC = () => {
  const { taskId = "" } = useParams();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const queryClient = useQueryClient();
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const tr = (ar: string, en: string) => (isAr ? ar : en);

  const [view, setView] = useState<ViewState>({ kind: "loading" });
  const [message, setMessage] = useState("");
  const [isRequesting, setIsRequesting] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);

  const apply = useCallback(
    async (access: TaskLinkAccess) => {
      if (access.status === "granted") {
        // Access may be brand new (just approved): refresh the company list first, otherwise the
        // board would not know this company yet and bounce to another one.
        try {
          await queryClient.fetchQuery({ queryKey: ["workspaces"], queryFn: taskflowService.getWorkspaces, staleTime: 0 });
        } catch {
          // the board loads it again anyway
        }
        queryClient.removeQueries({ queryKey: ["spaces", access.workspaceId] });
        navigate(`/w/${access.workspaceId}/space/${access.spaceId}?task=${access.taskId}`, { replace: true });
        return;
      }
      setView({ kind: "access", access });
    },
    [navigate, queryClient]
  );

  /** Ask the server where this link leads. `background`: polling, keep the current view on network errors. */
  const load = useCallback(
    async (background = false) => {
      try {
        await apply(await taskflowService.getTaskLinkAccess(taskId));
      } catch (err: any) {
        const status = err?.response?.status;
        if (status === 404 || status === 400) setView({ kind: "notFound" });
        else if (!background) setView({ kind: "error", message: err?.response?.data?.error?.message || err?.message || "Error" });
      }
    },
    [taskId, apply]
  );

  const check = useCallback(
    async ({ spinner = false, background = false }: { spinner?: boolean; background?: boolean } = {}) => {
      if (spinner) setIsChecking(true);
      await load(background);
      if (spinner) setIsChecking(false);
    },
    [load]
  );

  useEffect(() => {
    load();
  }, [load]);

  // While a request is waiting, look again now and then so approval lets them straight in
  const isPending = view.kind === "access" && view.access.status === "pending";
  useEffect(() => {
    if (!isPending) return;
    const id = window.setInterval(() => check({ background: true }), POLL_MS);
    return () => window.clearInterval(id);
  }, [isPending, check]);

  const requestAccess = async () => {
    setIsRequesting(true);
    setRequestError(null);
    try {
      await apply(await taskflowService.requestTaskAccess(taskId, message.trim() || undefined));
    } catch (err: any) {
      setRequestError(err?.response?.data?.error?.message || tr("تعذّر إرسال الطلب، حاول مرة أخرى", "Couldn't send the request, try again"));
    } finally {
      setIsRequesting(false);
    }
  };

  const switchAccount = async () => {
    await logout();
    navigate(`/login?next=${encodeURIComponent(`/t/${taskId}`)}`, { replace: true });
  };

  const iconBox = (Icon: React.ElementType, cls: string) => (
    <div className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border ${cls}`}>
      <Icon className="h-7 w-7" />
    </div>
  );

  const secondaryBtn =
    "inline-flex items-center justify-center gap-2 rounded-xl border border-[#261540] bg-[#0d071a] hover:bg-[#190d33] hover:border-[#b57ede]/40 px-4 py-2.5 text-sm font-semibold text-zinc-200 transition-colors cursor-pointer disabled:opacity-60";
  const primaryBtn =
    "inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#b57ede] hover:bg-[#a668d2] active:scale-[0.98] px-4 py-3 text-sm font-black text-black shadow-[0_0_20px_rgba(181,126,222,0.35)] transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed";

  const renderBody = () => {
    if (view.kind === "loading") {
      return (
        <div className="py-10 flex flex-col items-center gap-3 text-zinc-400">
          <Loader2 className="h-8 w-8 animate-spin text-[#b57ede]" />
          <p className="text-sm">{tr("جاري فتح المهمة…", "Opening the task…")}</p>
        </div>
      );
    }

    if (view.kind === "notFound") {
      return (
        <div className="space-y-5 text-center">
          {iconBox(SearchX, "border-zinc-700 bg-zinc-900 text-zinc-400")}
          <div className="space-y-1.5">
            <h1 className="text-xl font-black text-white">{tr("المهمة غير موجودة", "Task not found")}</h1>
            <p className="text-sm text-zinc-400">{tr("ربما حُذفت المهمة أو أن الرابط غير صحيح.", "It may have been deleted, or the link is wrong.")}</p>
          </div>
          <button type="button" onClick={() => navigate("/", { replace: true })} className={primaryBtn}>
            <Home className="h-4 w-4" />
            {tr("الذهاب للرئيسية", "Go to my workspace")}
          </button>
        </div>
      );
    }

    if (view.kind === "error") {
      return (
        <div className="space-y-5 text-center">
          {iconBox(Ban, "border-red-500/30 bg-red-500/10 text-red-400")}
          <div className="space-y-1.5">
            <h1 className="text-xl font-black text-white">{tr("حدث خطأ", "Something went wrong")}</h1>
            <p className="text-sm text-zinc-400">{view.message}</p>
          </div>
          <button type="button" onClick={() => check({ spinner: true })} className={primaryBtn} disabled={isChecking}>
            {isChecking ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            {tr("إعادة المحاولة", "Try again")}
          </button>
        </div>
      );
    }

    const { access } = view;
    const where = (
      <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/5 border border-[#261540] px-2.5 py-1 text-zinc-200">
          <Building2 className="h-3.5 w-3.5 text-[#b57ede]" />
          {access.workspace.name}
        </span>
        {access.space && (
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/5 border border-[#261540] px-2.5 py-1 text-zinc-200">
            <Layers className="h-3.5 w-3.5 text-sky-400" />
            {access.space.name}
          </span>
        )}
      </div>
    );

    if (access.status === "suspended") {
      return (
        <div className="space-y-5 text-center">
          {iconBox(Ban, "border-amber-500/30 bg-amber-500/10 text-amber-400")}
          <div className="space-y-2">
            <h1 className="text-xl font-black text-white">{tr("حسابك موقوف في هذه الشركة", "Your access to this company is suspended")}</h1>
            <p className="text-sm text-zinc-400">{tr("تواصل مع مسؤول الشركة لإعادة تفعيل حسابك.", "Contact the company's administrator to restore it.")}</p>
          </div>
          {where}
        </div>
      );
    }

    if (access.status === "pending") {
      return (
        <div className="space-y-5 text-center">
          {iconBox(Clock, "border-[#c6ff00]/30 bg-[#c6ff00]/10 text-[#c6ff00]")}
          <div className="space-y-2">
            <h1 className="text-xl font-black text-white">{tr("تم إرسال طلبك", "Request sent")}</h1>
            <p className="text-sm text-zinc-400 leading-relaxed">
              {tr(
                "بانتظار موافقة المسؤول. ستصلك رسالة في الإشعارات عند الموافقة، وستفتح المهمة تلقائيًا إن بقيت هذه الصفحة مفتوحة.",
                "Waiting for an administrator to approve it. You'll get a notification, and this page opens the task automatically once you're in."
              )}
            </p>
          </div>
          {where}
          <button type="button" onClick={() => check({ spinner: true })} className={`${secondaryBtn} w-full`} disabled={isChecking}>
            {isChecking ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            {tr("تحقّق الآن", "Check now")}
          </button>
        </div>
      );
    }

    return (
      <div className="space-y-5">
        <div className="space-y-4 text-center">
          {iconBox(Lock, "border-[#b57ede]/30 bg-[#b57ede]/10 text-[#b57ede]")}
          <div className="space-y-2">
            <h1 className="text-xl font-black text-white">{tr("ليس لديك وصول لهذه المهمة بعد", "You don't have access to this task yet")}</h1>
            <p className="text-sm text-zinc-400 leading-relaxed">
              {access.reason === "workspace"
                ? tr(
                    "هذه المهمة تابعة لشركة لست عضوًا فيها. اطلب الوصول، وبعد موافقة المسؤول ستدخل مباشرةً.",
                    "This task belongs to a company you're not a member of. Ask for access and you'll get in once an administrator approves."
                  )
                : tr(
                    "أنت عضو في الشركة لكن ليس لديك وصول لهذا القسم. اطلب الوصول من المسؤول.",
                    "You're in this company but not in this department. Ask an administrator for access."
                  )}
            </p>
          </div>
          {where}
        </div>

        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-zinc-400">{tr("رسالة للمسؤول (اختياري)", "Note for the administrator (optional)")}</span>
          <textarea
            rows={2}
            maxLength={500}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={tr("مثلاً: أنا المصمم المسؤول عن هذا العميل", "e.g. I'm the designer working on this client")}
            className="w-full resize-none rounded-xl border border-[#261540] bg-black/40 px-3 py-2.5 text-sm text-white placeholder:text-zinc-600 outline-none focus:border-[#b57ede]/60"
          />
        </label>

        {requestError && <p className="text-xs text-red-400">{requestError}</p>}

        <button type="button" onClick={requestAccess} disabled={isRequesting} className={primaryBtn}>
          {isRequesting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4 rtl:-scale-x-100" />}
          {tr("طلب الوصول", "Request access")}
        </button>
      </div>
    );
  };

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-black text-white p-5 relative overflow-hidden">
      <div className="absolute top-0 left-1/4 w-[500px] h-[500px] bg-[#b57ede]/10 rounded-full blur-[140px] pointer-events-none" />
      <div className="absolute bottom-0 right-1/4 w-[420px] h-[420px] bg-[#031e19]/60 rounded-full blur-[120px] pointer-events-none" />

      <div className="relative z-10 w-full max-w-md space-y-4">
        <div className="flex items-center justify-between px-1">
          <img src={arabProLogo} alt="Arab Pro" className="h-9 w-auto object-contain" />
          <button
            type="button"
            onClick={() => i18n.changeLanguage(isAr ? "en" : "ar")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#261540] bg-[#0d071a] hover:bg-[#190d33] px-3 py-1.5 text-xs font-semibold text-zinc-300 cursor-pointer"
          >
            <Globe className="h-3.5 w-3.5 text-[#b57ede]" />
            {isAr ? "English" : "العربية"}
          </button>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 120, damping: 18 }}
          className="rounded-2xl border border-[#261540] bg-[#0a0614]/90 p-6 sm:p-8 shadow-[0_20px_60px_rgba(0,0,0,0.8)] backdrop-blur-xl"
        >
          {renderBody()}
        </motion.div>

        {view.kind !== "loading" && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-zinc-500">
            <span className="truncate">
              {tr("مسجّل الدخول كـ", "Signed in as")}{" "}
              <span dir="ltr" className="font-semibold text-zinc-300">
                {user?.email}
              </span>
            </span>
            <div className="flex items-center gap-3">
              <button type="button" onClick={switchAccount} className="inline-flex items-center gap-1 hover:text-white cursor-pointer">
                <LogOut className="h-3.5 w-3.5 rtl:-scale-x-100" />
                {tr("حساب آخر", "Other account")}
              </button>
              <button type="button" onClick={() => navigate("/")} className="inline-flex items-center gap-1 hover:text-white cursor-pointer">
                <Home className="h-3.5 w-3.5" />
                {tr("الرئيسية", "Home")}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
