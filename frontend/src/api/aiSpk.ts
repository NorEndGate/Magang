import { ApiError, apiRequest } from '@/lib/apiClient';
import type {
  AiAnalysisResponse,
  AiReviewRequest,
  AiTicketAnalysisListResponse,
  SpkDecisionResponse,
  SpkFinalizeRequest,
  SpkQueueRankingResponse,
  SpkSimulateRequest,
} from '@/types/api';

// --- AI Analysis ---

export function getTicketAiAnalysesRequest(
  projectId: number,
  ticketId: number,
): Promise<AiTicketAnalysisListResponse> {
  return apiRequest<AiTicketAnalysisListResponse>(
    `/projects/${projectId}/tickets/${ticketId}/ai-analysis`,
  );
}

export function runTicketAiAnalysisRequest(
  projectId: number,
  ticketId: number,
): Promise<AiAnalysisResponse> {
  return apiRequest<AiAnalysisResponse>(
    `/projects/${projectId}/tickets/${ticketId}/ai-analysis/run`,
    {
      method: 'POST',
    },
  );
}

export function reviewTicketAiAnalysisRequest(
  projectId: number,
  ticketId: number,
  analysisId: number,
  payload: AiReviewRequest,
): Promise<AiAnalysisResponse> {
  return apiRequest<AiAnalysisResponse>(
    `/projects/${projectId}/tickets/${ticketId}/ai-analysis/${analysisId}/review`,
    {
      method: 'POST',
      body: payload,
    },
  );
}

// --- SPK TOPSIS ---

export function finalizeTicketSpkRequest(
  projectId: number,
  ticketId: number,
  payload: SpkFinalizeRequest,
): Promise<SpkDecisionResponse> {
  return apiRequest<SpkDecisionResponse>(
    `/projects/${projectId}/spk/tickets/${ticketId}/finalize`,
    {
      method: 'POST',
      body: payload,
    },
  );
}

export async function getTicketSpkDecisionRequest(
  projectId: number,
  ticketId: number,
): Promise<SpkDecisionResponse | null> {
  try {
    return await apiRequest<SpkDecisionResponse>(
      `/projects/${projectId}/spk/tickets/${ticketId}/decision`,
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

export function getProjectSpkRankingRequest(
  projectId: number,
  asOfDate?: string,
): Promise<SpkQueueRankingResponse> {
  return apiRequest<SpkQueueRankingResponse>(`/projects/${projectId}/spk/ranking`, {
    query: {
      as_of_date: asOfDate || undefined,
    },
  });
}

export function simulateProjectSpkRequest(
  projectId: number,
  payload: SpkSimulateRequest,
): Promise<SpkQueueRankingResponse> {
  return apiRequest<SpkQueueRankingResponse>(
    `/projects/${projectId}/spk/simulate`,
    {
      method: 'POST',
      body: payload,
    },
  );
}
