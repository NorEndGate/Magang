import { apiRequest } from '@/lib/apiClient';
import type { HolidayCreate, HolidayResponse } from '@/types/api';

export function listHolidaysRequest(year?: number): Promise<HolidayResponse[]> {
  return apiRequest<HolidayResponse[]>('/holidays', {
    query: { year },
  });
}

export function createHolidayRequest(payload: HolidayCreate): Promise<HolidayResponse> {
  return apiRequest<HolidayResponse>('/holidays', {
    method: 'POST',
    body: payload,
  });
}

export function deleteHolidayRequest(holidayId: number): Promise<void> {
  return apiRequest<void>(`/holidays/${holidayId}`, {
    method: 'DELETE',
  });
}
