import { apiRequest } from './client';

export type ScheduleStatus = 'AVAILABLE' | 'HELD' | 'BOOKED';

export interface CaregiverSchedule {
  id: string;
  caregiverId: string;
  workDate: string;
  startTime: string;
  endTime: string;
  status: ScheduleStatus;
  bookingId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateScheduleInput {
  weeks?: number;
  workDate: string;
  startTime: string;
  endTime: string;
}

export const SCHEDULE_STATUS_LABELS: Record<ScheduleStatus, string> = {
  AVAILABLE: 'Trống',
  HELD: 'Đang giữ',
  BOOKED: 'Đã chốt',
};

export const schedulesApi = {
  listMine: (params?: { from?: string; to?: string }) => {
    const qs = new URLSearchParams();
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{ items: CaregiverSchedule[] }>(`/schedules/me${suffix}`);
  },

  create: (body: CreateScheduleInput) =>
    apiRequest<CaregiverSchedule>('/schedules', {
      method: 'POST',
      body,
    }),

  remove: (id: string) =>
    apiRequest<{ deleted: boolean; id: string }>(`/schedules/${id}`, {
      method: 'DELETE',
    }),
};
