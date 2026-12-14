import React from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { ThemeProvider } from "./contexts/ThemeContext";
import { Login } from "./features/auth/Login";
import { Register } from "./features/auth/Register";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { Dashboard } from "./pages/Dashboard";
import { TaskLinkPage } from "./pages/TaskLinkPage";
import { ConnectClaude } from "./features/auth/ConnectClaude";
import { ToastContainer } from "./components/ToastContainer";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { AppErrorBoundary } from "./components/AppErrorBoundary";
import { useToastStore } from "./stores/useToastStore";
import { inUiLanguage } from "./utils/apiErrors";
import { hideSplash } from "./utils/splash";

// Initialize TanStack Query Client with optimal defaults for project management
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
      staleTime: 5 * 60 * 1000, // 5 minutes
    },
  },
});

/** Fades out the opening splash (index.html) once we know who is signed in. */
const SplashGate: React.FC = () => {
  const { isLoading } = useAuth();
  React.useEffect(() => {
    if (!isLoading) hideSplash();
  }, [isLoading]);
  return null;
};

function App() {
  React.useEffect(() => {
    const handleError = (event: ErrorEvent) => {
      useToastStore.getState().addToast(inUiLanguage(event.message || "An unexpected error occurred", "صار خطأ غير متوقع، حدّث الصفحة وجرّب مرة ثانية."), "error");
    };
    const handleRejection = (event: PromiseRejectionEvent) => {
      const msg = event.reason?.response?.data?.error?.message || event.reason?.message || String(event.reason) || "Promise rejection error";
      useToastStore.getState().addToast(inUiLanguage(msg, "صار خطأ غير متوقع، جرّب مرة ثانية."), "error");
    };
    window.addEventListener("error", handleError);
    window.addEventListener("unhandledrejection", handleRejection);
    return () => {
      window.removeEventListener("error", handleError);
      window.removeEventListener("unhandledrejection", handleRejection);
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <SplashGate />
          <BrowserRouter>
            <AppErrorBoundary>
            <Routes>
              {/* Public Auth Routes */}
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />

              {/* Protected Routes */}
              <Route element={<ProtectedRoute />}>
                <Route path="/" element={<Dashboard />} />
                <Route path="/w/:workspaceId" element={<Dashboard />} />
                <Route path="/w/:workspaceId/space/:spaceId" element={<Dashboard />} />
                <Route path="/w/:workspaceId/profile/:userId" element={<Dashboard />} />
                <Route path="/w/:workspaceId/:tab" element={<Dashboard />} />
                <Route path="/admin" element={<Dashboard />} />
                {/* Shareable task link: opens the task or lets the person request access */}
                <Route path="/t/:taskId" element={<TaskLinkPage />} />
                {/* Claude connector sign-in: "allow Claude to read?" */}
                <Route path="/connect/claude" element={<ConnectClaude />} />
              </Route>

              {/* Fallback Catch-all Route */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            </AppErrorBoundary>
          </BrowserRouter>
          <ToastContainer />
          <ConfirmDialog />
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
