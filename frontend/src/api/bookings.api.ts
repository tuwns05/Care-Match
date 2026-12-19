import { apiRequest } from './client';

export interface Booking {
  id: string;
  customerId: string;
  patientId: string;
  serviceId: string;
  caregiverId: string | null;
  startTime: string;
  endTime: string;
  serviceAddress: string;
  totalAmount: string | number;
  status: string;
}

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
  paymentProvider: 'WALLET';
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
  listPendingInvitations: () => apiRequest<Booking[]>('/bookings/invitations/pending'),
  respondToInvitation: (bookingId: string) =>
    apiRequest<Booking>(`/bookings/${bookingId}/invitation/respond`, {
      method: 'POST',
      body: { accepted: true },
    }),
  checkIn: (bookingId: string) =>
    apiRequest<Booking>(`/bookings/${bookingId}/check-in`, { method: 'POST', body: {} }),
  checkOut: (bookingId: string) =>
    apiRequest<{ booking: Booking; settlement: { caregiverAmount: number; platformAmount: number } }>(
      `/bookings/${bookingId}/check-out`,
      { method: 'POST', body: {} },
    ),
};
