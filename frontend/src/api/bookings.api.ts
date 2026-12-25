import { apiRequest } from './client';

export interface AssignedCaregiver {
  userId: string;
  fullName: string | null;
  phone: string | null;
  avatarUrl: string | null;
  major: 'DOCTOR' | 'NURSE' | 'THERAPIST' | 'CAREGIVER' | null;
  department: string | null;
  experienceYears: number | null;
  ratingAvg: number;
  ratingCount: number;
}

export interface Booking {
  id: string;
  customerId: string;
  patientId: string;
  serviceId: string;
  caregiverId: string | null;
  assignedCaregiver?: AssignedCaregiver | null;
  symptomNote?: string;
  startTime: string;
  endTime: string;
  serviceAddress: string;
  totalAmount: string | number;
  paymentProvider?: 'WALLET' | 'CASH' | 'PAYOS' | 'MOCK';
  paymentStatus?: string;
  cancelReason?: string | null;
  checkedInAt?: string | null;
  checkedOutAt?: string | null;
  status: string;
}

export interface BookingStatusHistoryItem {
  id: string;
  bookingId: string;
  fromStatus: string | null;
  toStatus: string;
  changedBy: string | null;
  reason: string | null;
  createdAt: string;
}

export type BookingDetail = Booking & {
  history: BookingStatusHistoryItem[];
};

export interface BookingPage {
  items: Booking[];
  total: number;
  page: number;
  limit: number;
}

export interface CreateBookingInput {
  patientId: string;
  serviceId: string;
  symptomNote: string;
  startTime: string;
  endTime: string;
  serviceAddress: string;
  serviceLat: number;
  serviceLon: number;
  promotionCode?: string;
  totalAmount: number;
  paymentProvider: 'WALLET' | 'CASH';
}

export const bookingsApi = {
  create: (body: CreateBookingInput) =>
    apiRequest<{ id: string; status: string } & Record<string, unknown>>('/bookings', {
      method: 'POST',
      body,
    }),
  listMine: (params?: { page?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<BookingPage>(`/bookings${suffix}`);
  },
  getById: (bookingId: string) => apiRequest<BookingDetail>(`/bookings/${bookingId}`),
  listPendingInvitations: () => apiRequest<Booking[]>('/bookings/invitations/pending'),
  respondToInvitation: (bookingId: string, accepted = true, reason?: string) =>
    apiRequest<Booking>(`/bookings/${bookingId}/invitation/respond`, {
      method: 'POST',
      body: { accepted, ...(reason ? { reason } : {}) },
    }),
  cancel: (bookingId: string, reason: string) =>
    apiRequest<Booking>(`/bookings/${bookingId}/cancel`, {
      method: 'POST',
      body: { reason },
    }),
  checkIn: (bookingId: string) =>
    apiRequest<Booking>(`/bookings/${bookingId}/check-in`, { method: 'POST', body: {} }),
  checkOut: (bookingId: string) =>
    apiRequest<{
      booking: Booking;
      settlement: { caregiverAmount: number; platformAmount: number } | null;
    }>(`/bookings/${bookingId}/check-out`, { method: 'POST', body: {} }),
};
