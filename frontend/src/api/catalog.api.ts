import type { CareService, PaginatedResult, Promotion } from '../types';
import { apiRequest } from './client';

export interface CreateServiceInput {
  code: string;
  name: string;
  description?: string;
  requiredCertCode: string;
  unitPrice: number;
  unitType?: string;
  minDurationHours?: number;
}

export interface CreatePromotionInput {
  oncePerCustomer?: boolean;
  code: string;
  name: string;
  discountType: 'PERCENT' | 'FIXED';
  discountValue: number;
  startAt?: string;
  endAt?: string;
}

export const catalogApi = {
  listServices: (page = 1, limit = 20) =>
    apiRequest<PaginatedResult<CareService>>(`/services?page=${page}&limit=${limit}`),

  getServiceById: (id: string) => apiRequest<CareService>(`/services/${id}`),

  createService: (body: CreateServiceInput) =>
    apiRequest<CareService>('/services', { method: 'POST', body }),

  updateService: (id: string, body: Partial<CreateServiceInput>) =>
    apiRequest<CareService>(`/services/${id}`, { method: 'PATCH', body }),

  hideService: (id: string) => apiRequest<CareService>(`/services/${id}`, { method: 'DELETE' }),

  listPromotions: (page = 1, limit = 50) =>
    apiRequest<PaginatedResult<Promotion>>(`/promotions?page=${page}&limit=${limit}`),

  validatePromotion: (code: string) =>
    apiRequest<Promotion>(`/promotions/validate?code=${encodeURIComponent(code.trim())}`),

  createPromotion: (body: CreatePromotionInput) =>
    apiRequest<Promotion>('/promotions', { method: 'POST', body }),

  updatePromotion: (id: string, body: Partial<CreatePromotionInput> & { isActive?: boolean }) =>
    apiRequest<Promotion>(`/promotions/${id}`, { method: 'PATCH', body }),

  hidePromotion: (id: string) => apiRequest<Promotion>(`/promotions/${id}`, { method: 'DELETE' }),
};
