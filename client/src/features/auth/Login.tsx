import React, { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useNavigate, useSearchParams } from "react-router-dom";
import { safeNextPath } from "../../utils/taskLink";
import { useAuth } from "../../contexts/AuthContext";
import { Mail, Lock, Eye, EyeOff, Link2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AuthShell, AuthCard, AuthHeading, AuthField, PasswordToggle, AuthButton, AuthAlert, AuthSwitch } from "./AuthShell";

// Form validation schema generator using translation
const getLoginSchema = (t: any) =>
  z.object({
    email: z.string().email(t("validation.invalidEmail", "Please enter a valid email address")),
    password: z.string().min(1, t("validation.passwordRequired", "Password is required")),
  });

type LoginFormValues = z.infer<ReturnType<typeof getLoginSchema>>;

export const Login: React.FC = () => {
  const { login, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  // Where to go after signing in (e.g. a task link shared on WhatsApp)
  const [searchParams] = useSearchParams();
  const nextPath = safeNextPath(searchParams.get("next"));
  const nextQuery = nextPath ? `?next=${encodeURIComponent(nextPath)}` : "";
  const [showPassword, setShowPassword] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const tr = (ar: string, en: string) => (isAr ? ar : en);

  useEffect(() => {
    if (isAuthenticated) {
      navigate(nextPath || "/", { replace: true });
    }
  }, [isAuthenticated, navigate, nextPath]);

  const loginSchema = getLoginSchema(t);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const onSubmit = async (data: LoginFormValues) => {
    setApiError(null);
    try {
      await login(data.email, data.password);
      navigate(nextPath || "/", { replace: true });
    } catch (err: any) {
      // No response at all means the server could not be reached, not a wrong password.
      const errorMessage = !err?.response
        ? (isAr ? "ما قدرنا نوصل للسيرفر. تأكد من النت وجرّب مرة ثانية." : "Couldn't reach the server. Check your connection and try again.")
        : err.response.data?.error?.message || (isAr ? "بيانات الدخول غلط، جرّب مرة ثانية." : "Invalid credentials. Please try again.");
      setApiError(errorMessage);
    }
  };

  return (
    <AuthShell topLink={{ to: `/register${nextQuery}`, label: t("auth.createFreeAccount", "Create a free account") }}>
      <AuthCard>
        <AuthHeading
          title={tr("هلا بك من جديد", "Welcome back")}
          subtitle={tr("سجّل دخولك وكمّل شغلك مع فريقك", "Sign in to pick up where your team left off")}
        />

        {nextPath?.startsWith("/connect/claude") && (
          <div className="mb-6 flex items-start gap-2.5 rounded-xl border border-[#b57ede]/25 bg-[#b57ede]/[0.08] px-3.5 py-3 text-xs leading-relaxed text-zinc-200">
            <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-[#d8b4fe]" />
            <span>
              {tr(
                "سجّل دخولك عشان تربط Claude بحسابك. الربط للقراءة بس.",
                "Sign in to connect Claude to your account. The connection is read-only."
              )}
            </span>
          </div>
        )}

        {nextPath?.startsWith("/t/") && (
          <div className="mb-6 flex items-start gap-2.5 rounded-xl border border-[#b57ede]/25 bg-[#b57ede]/[0.08] px-3.5 py-3 text-xs leading-relaxed text-zinc-200">
            <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-[#d8b4fe]" />
            <span>
              {tr(
                "سجّل دخولك عشان تفتح المهمة اللي انرسلت لك. لو ما عندك صلاحية، تقدر تطلبها من المسؤول.",
                "Sign in with your email to open the task that was shared with you. If you don’t have access yet, you can request it."
              )}
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
          <AuthAlert message={apiError} />

          <AuthField
            id="email"
            type="email"
            label={t("auth.emailLabel", "Email Address")}
            icon={Mail}
            placeholder={t("auth.emailPlaceholder", "name@example.com")}
            autoComplete="email"
            disabled={isSubmitting}
            error={errors.email?.message}
            {...register("email")}
          />

          <AuthField
            id="password"
            type={showPassword ? "text" : "password"}
            label={t("auth.passwordLabel", "Password")}
            icon={Lock}
            placeholder={t("auth.passwordPlaceholder", "Enter password")}
            autoComplete="current-password"
            disabled={isSubmitting}
            error={errors.password?.message}
            trailing={
              <PasswordToggle
                shown={showPassword}
                onToggle={() => setShowPassword((prev) => !prev)}
                label={showPassword ? tr("إخفاء كلمة المرور", "Hide password") : tr("إظهار كلمة المرور", "Show password")}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </PasswordToggle>
            }
            {...register("password")}
          />

          <div className="pt-2">
            <AuthButton loading={isSubmitting} loadingText={t("auth.signingIn", "Signing in...")}>
              {t("auth.signIn", "Sign In")}
            </AuthButton>
          </div>
        </form>

        <AuthSwitch
          question={t("auth.newToTaskflow", "New to Arab Pro?")}
          to={`/register${nextQuery}`}
          label={t("auth.createFreeAccount", "Create a free account")}
        />
      </AuthCard>
    </AuthShell>
  );
};
