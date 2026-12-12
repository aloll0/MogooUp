import React, { useState, useEffect } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useNavigate, useSearchParams } from "react-router-dom";
import { safeNextPath } from "../../utils/taskLink";
import { useAuth } from "../../contexts/AuthContext";
import { Mail, Lock, User, Eye, EyeOff, Check, CheckCircle2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { AuthShell, AuthCard, AuthHeading, AuthField, PasswordToggle, AuthButton, AuthAlert, AuthSwitch } from "./AuthShell";

// Form validation matching backend Zod schema with localized errors
const getRegisterSchema = (t: any) =>
  z.object({
    fullName: z.string().min(2, t("validation.nameMin", "Full name must be at least 2 characters long")),
    email: z.string().email(t("validation.invalidEmail", "Please enter a valid email address")),
    password: z
      .string()
      .min(8, t("validation.passwordMin", "Password must be at least 8 characters long"))
      .regex(/[a-z]/, t("validation.passwordLower", "Must include at least one lowercase letter"))
      .regex(/[A-Z]/, t("validation.passwordUpper", "Must include at least one uppercase letter"))
      .regex(/[0-9]/, t("validation.passwordNumber", "Must include at least one number")),
  });

type RegisterFormValues = z.infer<ReturnType<typeof getRegisterSchema>>;

export const Register: React.FC = () => {
  const { register: registerApi, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = safeNextPath(searchParams.get("next"));
  const nextQuery = nextPath ? `?next=${encodeURIComponent(nextPath)}` : "";

  useEffect(() => {
    if (isAuthenticated) {
      navigate(nextPath || "/", { replace: true });
    }
  }, [isAuthenticated, navigate, nextPath]);

  const [showPassword, setShowPassword] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);
  const [registeredUser, setRegisteredUser] = useState<{ isApproved?: boolean; isSystemAdmin?: boolean } | null>(null);
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const tr = (ar: string, en: string) => (isAr ? ar : en);

  const registerSchema = getRegisterSchema(t);

  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      fullName: "",
      email: "",
      password: "",
    },
  });

  const password = useWatch({ control, name: "password" }) || "";
  const rules = [
    { ok: password.length >= 8, label: tr("8 أحرف أو أكثر", "8+ characters") },
    { ok: /[a-z]/.test(password), label: tr("حرف صغير (a-z)", "Lowercase (a-z)") },
    { ok: /[A-Z]/.test(password), label: tr("حرف كبير (A-Z)", "Uppercase (A-Z)") },
    { ok: /[0-9]/.test(password), label: tr("رقم (0-9)", "A number (0-9)") },
  ];

  const onSubmit = async (data: RegisterFormValues) => {
    setApiError(null);
    try {
      const result = await registerApi(data.email, data.fullName, data.password);
      setRegisteredUser(result || null);
      setIsSuccess(true);
    } catch (err: any) {
      const errorMessage =
        err?.response?.data?.error?.message || (isAr ? "ما قدرنا نسوّي الحساب، جرّب مرة ثانية." : "Registration failed. Please try again.");
      setApiError(errorMessage);
    }
  };

  if (isSuccess) {
    return (
      <AuthShell>
        <AuthCard>
          <div className="text-center">
            <motion.div
              className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-[#c6ff00]/25 bg-[#c6ff00]/10 text-[#c6ff00] shadow-[0_0_40px_-8px_rgba(198,255,0,0.45)]"
              initial={{ scale: 0.5, rotate: -12, opacity: 0 }}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              transition={{ type: "spring", stiffness: 220, damping: 14, delay: 0.2 }}
            >
              <CheckCircle2 className="h-8 w-8" />
            </motion.div>
            <h2 className="text-2xl font-bold text-white">{t("auth.registerSuccessTitle", "Registration Successful!")}</h2>
            <p className="mt-3 text-sm leading-relaxed text-zinc-300">
              {registeredUser?.isSystemAdmin || registeredUser?.isApproved
                ? t(
                    "auth.adminRegisteredDesc",
                    "Your account has been registered as the Primary System Administrator! You can now log in immediately to start setting up your workspaces and team."
                  )
                : t(
                    "auth.pendingApprovalDesc",
                    "Your account has been created successfully! It is now pending administrator approval. Once a System Administrator approves your account, you will be able to log in."
                  )}
            </p>
            <div className="mt-8">
              <AuthButton type="button" loadingText="" onClick={() => navigate(`/login${nextQuery}`)}>
                {t("auth.goToLogin", "Go to Login")}
              </AuthButton>
            </div>
          </div>
        </AuthCard>
      </AuthShell>
    );
  }

  return (
    <AuthShell topLink={{ to: `/login${nextQuery}`, label: t("auth.signIn", "Sign In") }}>
      <AuthCard>
        <AuthHeading
          title={tr("انضم لعرب برو", "Join Arab Pro")}
          subtitle={tr("سوّ حسابك وابدأ تنظّم شغل فريقك", "Create your account and get your team organised")}
        />

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
          <AuthAlert message={apiError} />

          <AuthField
            id="fullName"
            type="text"
            label={t("auth.fullNameLabel", "Full Name")}
            icon={User}
            placeholder={t("auth.fullNamePlaceholder", "Full Name")}
            autoComplete="name"
            disabled={isSubmitting}
            error={errors.fullName?.message}
            {...register("fullName")}
          />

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

          <div className="space-y-2.5">
            <AuthField
              id="password"
              type={showPassword ? "text" : "password"}
              label={t("auth.passwordLabel", "Password")}
              icon={Lock}
              placeholder={t("auth.createPasswordPlaceholder", "Create a strong password")}
              autoComplete="new-password"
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
            <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 ps-1">
              {rules.map((r) => (
                <li key={r.label} className={`flex items-center gap-1.5 text-[11px] transition-colors ${r.ok ? "text-[#c6ff00]" : "text-zinc-500"}`}>
                  <span
                    className={`flex h-3.5 w-3.5 items-center justify-center rounded-full border transition-all ${
                      r.ok ? "border-[#c6ff00]/60 bg-[#c6ff00]/15" : "border-zinc-600"
                    }`}
                  >
                    {r.ok && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
                  </span>
                  {r.label}
                </li>
              ))}
            </ul>
          </div>

          <div className="pt-2">
            <AuthButton loading={isSubmitting} loadingText={t("auth.creatingAccount", "Creating account...")}>
              {t("auth.register", "Register")}
            </AuthButton>
          </div>
        </form>

        <AuthSwitch question={t("auth.alreadyHaveAccount", "Already have an account?")} to={`/login${nextQuery}`} label={t("auth.signIn", "Sign In")} />
      </AuthCard>
    </AuthShell>
  );
};
