import { apiRequest } from './client';

export type CareRecordNoteType =
  | 'MEDICATION'
  | 'MEAL'
  | 'EXERCISE'
  | 'OBSERVATION'
  | 'INCIDENT';

export interface VitalSigns {
  bloodPressure?: string;
  heartRate?: number;
  temperature?: number;
  spo2?: number;
}

export interface CareRecord {
  id: string;
  bookingId: string;
  caregiverId: string;
  patientId: string | null;
  noteType: CareRecordNoteType;
  vitalSigns: VitalSigns | null;
  content: string;
  recordedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCareRecordInput {
  bookingId: string;
  noteType: CareRecordNoteType;
  vitalSigns?: VitalSigns;
  content: string;
  recordedAt?: string;
}

export const CARE_RECORD_TYPE_LABELS: Record<CareRecordNoteType, string> = {
  OBSERVATION: 'Theo dõi sinh hiệu',
  MEDICATION: 'Dùng thuốc',
  MEAL: 'Dinh dưỡng',
  EXERCISE: 'Vận động / VLTL',
  INCIDENT: 'Sự cố y tế',
};

export const careRecordsApi = {
  listByBooking: (bookingId: string) =>
    apiRequest<{ bookingId: string; items: CareRecord[] }>(
      `/care-records?bookingId=${encodeURIComponent(bookingId)}`,
    ),

  create: (body: CreateCareRecordInput) =>
    apiRequest<CareRecord>('/care-records', {
      method: 'POST',
      body,
    }),
};
