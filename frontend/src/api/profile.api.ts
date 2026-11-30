import type {
  CaregiverCertificate,
  CaregiverProfile,
  CaregiverStatus,
  PaginatedResult,
  Patient,
  Specialty,
} from '../types';
import { apiRequest } from './client';

export interface PatientInput {
  fullName: string;
  relationship?: string;
  dateOfBirth?: string;
  gender?: string;
  underlyingConditions?: string;
  allergies?: string;
}

export interface CaregiverProfileInput {
  major: Specialty;
  department: string;
  experienceYears: number;
  skillsDescription: string;
  certificates?: CaregiverCertificate[];
  baseAddress: string;
  baseLat: number;
  baseLon: number;
}

export const profileApi = {
  listMyPatients: (page = 1, limit = 50) =>
    apiRequest<PaginatedResult<Patient>>(`/patients?page=${page}&limit=${limit}`),

  createPatient: (body: PatientInput) =>
    apiRequest<Patient>('/patients', { method: 'POST', body }),

  updatePatient: (id: string, body: Partial<PatientInput>) =>
    apiRequest<Patient>(`/patients/${id}`, { method: 'PATCH', body }),

  hidePatient: (id: string) => apiRequest<Patient>(`/patients/${id}`, { method: 'DELETE' }),

  getMyCaregiverProfile: () => apiRequest<CaregiverProfile>('/caregivers/me'),

  createMyCaregiverProfile: (body: CaregiverProfileInput) =>
    apiRequest<CaregiverProfile>('/caregivers/me', { method: 'POST', body }),

  updateMyCaregiverProfile: (body: Partial<CaregiverProfileInput>) =>
    apiRequest<CaregiverProfile>('/caregivers/me', { method: 'PATCH', body }),

  listCaregivers: (params?: {
    specialty?: string;
    status?: string;
    page?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.specialty) qs.set('specialty', params.specialty);
    if (params?.status) qs.set('status', params.status);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<PaginatedResult<CaregiverProfile>>(`/caregivers${suffix}`);
  },

  approveCaregiver: (id: string, body: { status: CaregiverStatus; reason?: string }) =>
    apiRequest<CaregiverProfile>(`/caregivers/${id}/approval`, { method: 'PATCH', body }),
};
