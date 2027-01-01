import { apiRequest } from '@/lib/apiClient';
import type {
  ChangePasswordRequest,
  DatabaseHealthResponse,
  HealthResponse,
  LoginRequest,
  NotificationResponse,
  TokenResponse,
  UserMeResponse,
} from '@/types/api';

export function loginRequest(payload: LoginRequest): Promise<TokenResponse> {
  return apiRequest<TokenResponse>('/auth/login', {
    method: 'POST',
    body: payload,
    skipAuth: true,
    suppressUnauthorizedEvent: true,
  });
}

export function getMeRequest(): Promise<UserMeResponse> {
  return apiRequest<UserMeResponse>('/auth/me');
}

export function changePasswordRequest(
  payload: ChangePasswordRequest,
): Promise<UserMeResponse> {
  return apiRequest<UserMeResponse>('/auth/change-password', {
    method: 'POST',
    body: payload,
  });
}

export function getHealthRequest(): Promise<HealthResponse> {
  return apiRequest<HealthResponse>('/health', {
    skipAuth: true,
    suppressUnauthorizedEvent: true,
  });
}

export function getDatabaseHealthRequest(): Promise<DatabaseHealthResponse> {
  return apiRequest<DatabaseHealthResponse>('/health/database', {
    skipAuth: true,
    suppressUnauthorizedEvent: true,
  });
}

export function getUnreadNotificationsRequest(): Promise<NotificationResponse[]> {
  return apiRequest<NotificationResponse[]>('/notifications', {
    query: { unread_only: true },
  });
}
