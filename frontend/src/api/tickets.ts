import { apiFetchBlob, apiRequest } from '@/lib/apiClient';
import type {
  CancellationReviewRequest,
  PriorityLabel,
  TicketAssignRequest,
  TicketAttachmentResponse,
  TicketCancelRequest,
  TicketCancelResponse,
  TicketCommentCreate,
  TicketCommentResponse,
  TicketCreate,
  TicketDetailResponse,
  TicketStatus,
  TicketStatusTransitionRequest,
  TicketSummaryResponse,
  TicketUpdateReview,
} from '@/types/api';

export interface ListTicketsParams {
  search?: string;
  status?: TicketStatus | '';
  category_id?: number | null;
  priority?: PriorityLabel | '';
  assigned_resolver_id?: number | null;
  is_overdue?: boolean | null;
  has_pending_cancellation?: boolean | null;
}

export function listTicketsRequest(
  projectId: number,
  params: ListTicketsParams = {},
): Promise<TicketSummaryResponse[]> {
  return apiRequest<TicketSummaryResponse[]>(`/projects/${projectId}/tickets`, {
    query: {
      search: params.search?.trim() || undefined,
      status: params.status || undefined,
      category_id: params.category_id ?? undefined,
      priority: params.priority || undefined,
      assigned_resolver_id: params.assigned_resolver_id ?? undefined,
      is_overdue:
        params.is_overdue === null || params.is_overdue === undefined
          ? undefined
          : params.is_overdue,
      has_pending_cancellation:
        params.has_pending_cancellation === null ||
        params.has_pending_cancellation === undefined
          ? undefined
          : params.has_pending_cancellation,
    },
  });
}

export function createTicketRequest(
  projectId: number,
  payload: TicketCreate,
): Promise<TicketDetailResponse> {
  return apiRequest<TicketDetailResponse>(`/projects/${projectId}/tickets`, {
    method: 'POST',
    body: payload,
  });
}

export function getTicketDetailRequest(
  projectId: number,
  ticketId: number,
): Promise<TicketDetailResponse> {
  return apiRequest<TicketDetailResponse>(
    `/projects/${projectId}/tickets/${ticketId}`,
  );
}

export function updateTicketReviewRequest(
  projectId: number,
  ticketId: number,
  payload: TicketUpdateReview,
): Promise<TicketDetailResponse> {
  return apiRequest<TicketDetailResponse>(
    `/projects/${projectId}/tickets/${ticketId}`,
    {
      method: 'PATCH',
      body: payload,
    },
  );
}

export function assignTicketRequest(
  projectId: number,
  ticketId: number,
  payload: TicketAssignRequest,
): Promise<TicketDetailResponse> {
  return apiRequest<TicketDetailResponse>(
    `/projects/${projectId}/tickets/${ticketId}/assign`,
    {
      method: 'POST',
      body: payload,
    },
  );
}

export function transitionTicketStatusRequest(
  projectId: number,
  ticketId: number,
  payload: TicketStatusTransitionRequest,
): Promise<TicketDetailResponse> {
  return apiRequest<TicketDetailResponse>(
    `/projects/${projectId}/tickets/${ticketId}/status`,
    {
      method: 'POST',
      body: payload,
    },
  );
}

export function addTicketCommentRequest(
  projectId: number,
  ticketId: number,
  payload: TicketCommentCreate,
): Promise<TicketCommentResponse> {
  return apiRequest<TicketCommentResponse>(
    `/projects/${projectId}/tickets/${ticketId}/comments`,
    {
      method: 'POST',
      body: payload,
    },
  );
}

export function uploadTicketAttachmentRequest(
  projectId: number,
  ticketId: number,
  file: File,
): Promise<TicketAttachmentResponse> {
  const formData = new FormData();
  formData.append('file', file);
  return apiRequest<TicketAttachmentResponse>(
    `/projects/${projectId}/tickets/${ticketId}/attachments`,
    {
      method: 'POST',
      body: formData,
    },
  );
}

export function downloadTicketAttachmentBlob(downloadUrl: string): Promise<Blob> {
  return apiFetchBlob(downloadUrl);
}

export function cancelTicketRequest(
  projectId: number,
  ticketId: number,
  payload: TicketCancelRequest,
): Promise<TicketCancelResponse> {
  return apiRequest<TicketCancelResponse>(
    `/projects/${projectId}/tickets/${ticketId}/cancel`,
    {
      method: 'POST',
      body: payload,
    },
  );
}

export function reviewCancellationRequest(
  projectId: number,
  ticketId: number,
  requestId: number,
  payload: CancellationReviewRequest,
): Promise<TicketDetailResponse> {
  return apiRequest<TicketDetailResponse>(
    `/projects/${projectId}/tickets/${ticketId}/cancellation-requests/${requestId}/review`,
    {
      method: 'POST',
      body: payload,
    },
  );
}
