import { apiRequest } from '@/lib/apiClient';
import type {
  DashboardSummaryResponse,
  MarkAllReadResponse,
  NotificationResponse,
  OverdueEvaluationResponse,
} from '@/types/api';

export function getGlobalDashboardRequest(
  asOfDate?: string,
): Promise<DashboardSummaryResponse> {
  return apiRequest<DashboardSummaryResponse>('/dashboard/summary', {
    query: { as_of_date: asOfDate || undefined },
  });
}

export function getProjectDashboardRequest(
  projectId: number,
  asOfDate?: string,
): Promise<DashboardSummaryResponse> {
  return apiRequest<DashboardSummaryResponse>(
    `/projects/${projectId}/dashboard`,
    {
      query: { as_of_date: asOfDate || undefined },
    },
  );
}

export interface ListNotificationsParams {
  unread_only?: boolean;
  project_id?: number | null;
}

export function listNotificationsRequest(
  params: ListNotificationsParams = {},
): Promise<NotificationResponse[]> {
  return apiRequest<NotificationResponse[]>('/notifications', {
    query: {
      unread_only: params.unread_only ? true : undefined,
      project_id: params.project_id ?? undefined,
    },
  });
}

export function markNotificationReadRequest(
  notificationId: number,
): Promise<NotificationResponse> {
  return apiRequest<NotificationResponse>(
    `/notifications/${notificationId}/read`,
    {
      method: 'POST',
    },
  );
}

export function markAllNotificationsReadRequest(): Promise<MarkAllReadResponse> {
  return apiRequest<MarkAllReadResponse>('/notifications/read-all', {
    method: 'POST',
  });
}

export function evaluateProjectOverdueRequest(
  projectId: number,
  asOfDate?: string,
): Promise<OverdueEvaluationResponse> {
  return apiRequest<OverdueEvaluationResponse>(
    `/projects/${projectId}/overdue/evaluate`,
    {
      method: 'POST',
      query: { as_of_date: asOfDate || undefined },
    },
  );
}
