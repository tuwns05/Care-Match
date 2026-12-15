import { apiRequest } from './client';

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
};
