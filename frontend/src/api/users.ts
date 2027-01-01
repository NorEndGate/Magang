import { apiRequest } from '@/lib/apiClient';
import type { UserCreate, UserResponse, UserUpdate } from '@/types/api';

export interface ListUsersParams {
  search?: string;
  is_active?: boolean | null;
}

export function listUsersRequest(params: ListUsersParams = {}): Promise<UserResponse[]> {
  return apiRequest<UserResponse[]>('/users', {
    query: {
      search: params.search?.trim() || undefined,
      is_active:
        params.is_active === null || params.is_active === undefined
          ? undefined
          : params.is_active,
    },
  });
}

export function createUserRequest(payload: UserCreate): Promise<UserResponse> {
  return apiRequest<UserResponse>('/users', {
    method: 'POST',
    body: payload,
  });
}

export function updateUserRequest(
  userId: number,
  payload: UserUpdate,
): Promise<UserResponse> {
  return apiRequest<UserResponse>(`/users/${userId}`, {
    method: 'PATCH',
    body: payload,
  });
}
