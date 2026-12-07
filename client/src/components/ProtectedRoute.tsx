import React from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { Loader2 } from "lucide-react";

export const ProtectedRoute: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-zinc-50 dark:bg-zinc-950 transition-theme">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-purple-600" />
          <span className="text-sm font-medium text-zinc-500 dark:text-zinc-400">Loading your workspace...</span>
        </div>
      </div>
    );
  }

  // Redirect to login if user session is not validated; come back here afterwards
  // (e.g. a task link shared on WhatsApp)
  if (!isAuthenticated) {
    const here = `${location.pathname}${location.search}`;
    const to = here && here !== "/" ? `/login?next=${encodeURIComponent(here)}` : "/login";
    return <Navigate to={to} replace />;
  }

  // Render child routes
  return <Outlet />;
};
