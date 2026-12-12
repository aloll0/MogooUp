import React from "react";
import { AlertTriangle, RotateCw, Home } from "lucide-react";
import { hideSplash } from "../utils/splash";

interface State {
  hasError: boolean;
}

/**
 * Last line of defence: if a screen throws while rendering, show a way back
 * (reload / home) instead of unmounting the whole app into a black page.
 */
export class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    hideSplash();
    console.error("App crashed while rendering:", error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    const isAr = (document.documentElement.lang || "").startsWith("ar");
    const tr = (ar: string, en: string) => (isAr ? ar : en);

    return (
      <div dir={isAr ? "rtl" : "ltr"} className="min-h-dvh flex items-center justify-center p-6 bg-zinc-50 dark:bg-zinc-950">
        <div className="w-full max-w-sm text-center rounded-3xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-8 shadow-xl">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-500">
            <AlertTriangle className="h-7 w-7" />
          </div>
          <h1 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">{tr("صار خطأ في عرض الصفحة", "Something went wrong")}</h1>
          <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
            {tr("حدّث الصفحة وكمّل شغلك. اللي انحفظ على السيرفر ما يضيع.", "Reload the page to carry on. Anything already saved is safe.")}
          </p>
          <div className="mt-6 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 rounded-xl bg-purple-600 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-700 cursor-pointer"
            >
              <RotateCw className="h-4 w-4" />
              {tr("حدّث الصفحة", "Reload")}
            </button>
            <button
              type="button"
              onClick={() => window.location.assign("/")}
              className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 dark:border-zinc-700 px-4 py-2 text-sm font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <Home className="h-4 w-4" />
              {tr("الرئيسية", "Home")}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
