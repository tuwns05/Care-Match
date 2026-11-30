import type { PaginatedResult, Role, User } from '../types';
import { apiRequest } from './client';

export interface RegisterInput {
  email: string;
  phone: string;
  password: string;
  fullName?: string;
  role: Extract<Role, 'CUSTOMER' | 'CAREGIVER'>;
}

export interface LoginInput {
  emailOrPhone: string;
  password: string;
}

export interface LoginResponse {
  accessToken: string;
  user: User;
}

export const authApi = {
  register: (body: RegisterInput) =>
    apiRequest<User>('/auth/register', { method: 'POST', body, skipAuthRefresh: true }),

  login: (body: LoginInput) =>
    apiRequest<LoginResponse>('/auth/login', { method: 'POST', body, skipAuthRefresh: true }),

  logout: () => apiRequest<{ success: boolean }>('/auth/logout', { method: 'POST' }),

  getMe: () => apiRequest<User>('/users/me'),

  updateMe: (body: { fullName?: string; phone?: string; avatarUrl?: string }) =>
    apiRequest<User>('/users/me', { method: 'PATCH', body }),

  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    apiRequest<{ success: boolean }>('/users/me/password', { method: 'PATCH', body }),

  listUsers: (params?: { role?: string; status?: string; page?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.role) qs.set('role', params.role);
    if (params?.status) qs.set('status', params.status);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<PaginatedResult<User>>(`/users${suffix}`);
  },

  updateUserStatus: (id: string, body: { status: string; reason?: string }) =>
    apiRequest<User>(`/users/${id}/status`, { method: 'PATCH', body }),
};
