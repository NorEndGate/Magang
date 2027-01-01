import type { ApiErrorPayload, ApiValidationErrorItem } from '@/types/api';

const DEFAULT_API_BASE_URL = 'http://127.0.0.1:8080/api/v1';

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL?.trim() || DEFAULT_API_BASE_URL
).replace(/\/+$/, '');

export const TOKEN_STORAGE_KEY = 'axioma_access_token';
export const ACTIVE_PROJECT_STORAGE_KEY = 'axioma_active_project_id';
export const UNAUTHORIZED_EVENT = 'axioma:unauthorized';

export class ApiError extends Error {
  status: number;
  errorCode: string;
  errors?: ApiValidationErrorItem[];

  constructor(
    status: number,
    errorCode: string,
    detail: string,
    errors?: ApiValidationErrorItem[],
  ) {
    super(detail);
    this.name = 'ApiError';
    this.status = status;
    this.errorCode = errorCode;
    this.errors = errors;
  }
}

export function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Abaikan jika storage tidak tersedia
  }
}

export function getErrorMessage(error: unknown, fallback = 'Terjadi kesalahan saat menghubungi server'): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

type QueryValue = string | number | boolean | null | undefined;

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, QueryValue>;
  skipAuth?: boolean;
  suppressUnauthorizedEvent?: boolean;
  signal?: AbortSignal;
}

function buildUrl(path: string, query?: Record<string, QueryValue>): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = new URL(`${API_BASE_URL}${normalizedPath}`);

  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, String(value));
      }
    }
  }

  return url.toString();
}

async function parseErrorResponse(response: Response): Promise<ApiError> {
  try {
    const data = (await response.json()) as Partial<ApiErrorPayload>;
    const detail =
      typeof data.detail === 'string' && data.detail.trim()
        ? data.detail
        : `Permintaan gagal dengan status HTTP ${response.status}`;
    const errorCode =
      typeof data.error_code === 'string' && data.error_code.trim()
        ? data.error_code
        : `HTTP_${response.status}`;
    return new ApiError(response.status, errorCode, detail, data.errors);
  } catch {
    return new ApiError(
      response.status,
      `HTTP_${response.status}`,
      `Permintaan gagal dengan status HTTP ${response.status}`,
    );
  }
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const {
    method = 'GET',
    body,
    query,
    skipAuth = false,
    suppressUnauthorizedEvent = false,
    signal,
  } = options;

  const headers = new Headers();
  headers.set('Accept', 'application/json');

  if (!skipAuth) {
    const token = getStoredToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  let fetchBody: BodyInit | undefined;
  if (body instanceof FormData) {
    fetchBody = body;
  } else if (body !== undefined) {
    headers.set('Content-Type', 'application/json');
    fetchBody = JSON.stringify(body);
  }

  let response: Response;
  try {
    response = await fetch(buildUrl(path, query), {
      method,
      headers,
      body: fetchBody,
      signal,
    });
  } catch {
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      `Tidak dapat terhubung ke backend (${API_BASE_URL}). Pastikan server FastAPI lokal sedang berjalan di port 8080.`,
    );
  }

  if (!response.ok) {
    const apiError = await parseErrorResponse(response);
    if (response.status === 401 && !suppressUnauthorizedEvent) {
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
    }
    throw apiError;
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export async function apiFetchBlob(pathOrAbsoluteApiPath: string): Promise<Blob> {
  const headers = new Headers();
  const token = getStoredToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let targetUrl: string;
  if (pathOrAbsoluteApiPath.startsWith('http://') || pathOrAbsoluteApiPath.startsWith('https://')) {
    targetUrl = pathOrAbsoluteApiPath;
  } else if (pathOrAbsoluteApiPath.startsWith('/api/v1/')) {
    const origin = new URL(API_BASE_URL).origin;
    targetUrl = `${origin}${pathOrAbsoluteApiPath}`;
  } else {
    targetUrl = buildUrl(pathOrAbsoluteApiPath);
  }

  const response = await fetch(targetUrl, { method: 'GET', headers });
  if (!response.ok) {
    const apiError = await parseErrorResponse(response);
    if (response.status === 401) {
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
    }
    throw apiError;
  }
  return await response.blob();
}
