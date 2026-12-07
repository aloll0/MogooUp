import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { taskflowService } from "../services/taskflowService";
import { useToastStore } from "../stores/useToastStore";

export const ACCESS_REQUESTS_KEY = ["accessRequests", "pending"] as const;

/** Approve / reject shared-link access requests; refreshes everything that depends on membership. */
export const useAccessRequestActions = (isAr: boolean) => {
  const queryClient = useQueryClient();
  const tr = (ar: string, en: string) => (isAr ? ar : en);
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["accessRequests"] });
    queryClient.invalidateQueries({ queryKey: ["members"] });
    queryClient.invalidateQueries({ queryKey: ["adminCompanies"] });
    queryClient.invalidateQueries({ queryKey: ["spaces"] });
    queryClient.invalidateQueries({ queryKey: ["notifications"] });
  };
  const onError = (err: any, fallback: string) => {
    const msg = err?.response?.data?.error?.message || fallback;
    useToastStore.getState().addToast(msg, err?.response?.status === 409 ? "info" : "error");
    refresh();
  };

  const approve = useMutation({
    mutationFn: (v: { id: string; role?: string }) => taskflowService.approveAccessRequest(v.id, v.role || "member"),
    onSuccess: () => {
      refresh();
      useToastStore.getState().addToast(tr("تمت الموافقة — يمكنه الآن فتح المهمة", "Approved — they can open the task now"), "success");
    },
    onError: (e) => onError(e, tr("تعذّرت الموافقة على الطلب", "Couldn't approve the request")),
  });
  const reject = useMutation({
    mutationFn: (id: string) => taskflowService.rejectAccessRequest(id),
    onSuccess: () => {
      refresh();
      useToastStore.getState().addToast(tr("تم رفض الطلب", "Request rejected"), "success");
    },
    onError: (e) => onError(e, tr("تعذّر رفض الطلب", "Couldn't reject the request")),
  });
  return { approve, reject };
};

export const usePendingAccessRequests = (enabled = true) =>
  useQuery({
    queryKey: ACCESS_REQUESTS_KEY,
    queryFn: () => taskflowService.getAccessRequests("pending"),
    enabled,
    refetchInterval: 30000,
    staleTime: 10000,
  });
