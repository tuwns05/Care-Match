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

export interface ReportField {
  label: string;
  unit: string;
  type: 'text' | 'number';
  required: boolean;
}
export type Provider = 'CASH' | 'WALLET' | 'PAYOS';
export interface Price {
  base: number;
  fees: { label: string; amount: number }[];
  total: number;
  deposit: number;
}
export interface Quote {
  total: number;
  deposit: number;
  initial: number;
  remaining: number;
  scheduled: boolean;
  items: Price[];
}
export interface Surcharge {
  kind: 'INSTANT' | 'NIGHT' | 'WEEKEND' | 'HOLIDAY';
  enabled: boolean;
  percent: boolean;
  value: number;
  from: number;
  until: number;
  dates: string[];
}
export interface BookingRules {
  depositMinutes: number;
  surcharges: Surcharge[];
  enabled: boolean;
  days: number;
  weeks: number;
  slots: number;
  radius: number;
  hours: number;
  hourLimits: { serviceId: string; minDuration: number; hours: number }[];
  moveMinutes: number;
  penaltyPoints: number;
}

export interface ScheduledOffer {
  offerVersion: number;
  id: string;
  startTime: string;
  endTime: string;
  serviceName: string;
  area: string;
  distanceKm: number;
  income: number;
  direct: boolean;
  starts?: string[];
  requirement: string;
  age?: number;
  gender?: string;
  care?: string;
  expiresAt?: number;
  paymentProvider?: string;
}

export type ScheduledAction =
  'confirm' | 'split' | 'move' | 'approve' | 'reject' | 'wait' | 'cancel' | 'replace';

export interface Booking {
  billing?: Omit<Price, 'total'> & {
    scheduled: boolean;
    remaining: number;
    initial: number;
    stage: 'PENDING' | 'DEPOSIT' | 'READY' | 'CLOSED';
    expiresAt?: number;
    payUrl?: string;
    reportedAt?: number;
    depositProvider?: 'WALLET' | 'PAYOS';
    groupId: string;
    debtConsent: boolean;
  };
  shift?: { fields?: ReportField[]; report?: boolean; early?: string; gps?: string };
  attendance?: { evidencePending?: boolean; wait?: boolean; asked?: boolean };
  asap?: boolean;
  dispatch?: {
    scheduled?: {
      created: number;
      version: number;
      directUntil?: number;
      exclusive?: boolean;
      phase: 'board' | 'exclusive' | 'choice' | 'wait';
      confirmed?: boolean;
      reminded?: boolean;
      asked?: boolean;
      expanded?: boolean;
      move?: { startTime: string; expires: number };
      until?: number;
      urgent?: boolean;
      count?: number;
      declined?: boolean;
    };
    replacing?: boolean;
    deadline: number;
    instant?: {
      routed?: boolean;
      departure?: { from: number; started?: number; auto: boolean };
      asap: boolean;
      phase: 'choice' | 'search' | 'wait';
    };
  };
  seriesId?: string;
  grossAmount?: number | string;
  cancellationFee?: number | string;
  offerKind?: 'invite' | 'board';
  expiresAt?: number;
  starts?: string[];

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
  serviceLat?: number | null;
  serviceLon?: number | null;
  totalAmount: string | number;
  paymentProvider?: 'WALLET' | 'CASH' | 'PAYOS' | 'MOCK';
  paymentStatus?: string;
  cancelReason?: string | null;
  requiresArrival?: boolean;
  arrivedAt?: string | null;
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
  asap?: boolean;
  preferredId?: string;
  fallback?: boolean;
  weeks?: number;
  offsets?: number[];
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
  paymentProvider: Provider;
  depositProvider?: Exclude<Provider, 'CASH'>;
  debtConsent?: boolean;
  quoteTotal?: number;
  quoteInitial?: number;
  quoteScheduled?: boolean;
}

export type Preferences = {
  auto: boolean;
  manualFallback: boolean;
  recurring: boolean;
  radius: number;
  notice: number;
  from: number;
  until: number;
  services: string[];
};
type PreferencesResponse = {
  settings: Preferences;
  reputation: number;
  lockedUntil: string | null;
};
export type Journey =
  | { point: null }
  | {
      point: { lat: number; lon: number; at: number };
      destination: [number, number];
      trip: number;
      line: [number, number][];
    };
export const bookingsApi = {
  rules: () => apiRequest<BookingRules>('/bookings/rules'),
  saveRules: (body: BookingRules) =>
    apiRequest<BookingRules>('/bookings/rules', { method: 'POST', body }),
  scheduledOffers: (query: URLSearchParams) =>
    apiRequest<{ items: ScheduledOffer[]; total: number }>('/bookings/scheduled/offers?' + query),
  scheduledAction: (id: string, version: number, action: ScheduledAction, startTime?: string) =>
    apiRequest(`/bookings/${id}/scheduled-action`, {
      method: 'POST',
      body: { version, action, startTime },
    }),
  depart: (id: string, session: string) =>
    apiRequest<{ started: number }>(`/bookings/${id}/depart`, {
      method: 'POST',
      body: { session },
    }),
  journey: (id: string) => apiRequest<Journey>(`/bookings/${id}/journey`),
  attendance: (id: string, action: 'wait' | 'replace' | 'customer-absent') =>
    apiRequest<Booking>(`/bookings/${id}/${action}`, { method: 'POST', body: {} }),
  incidents: () =>
    apiRequest<
      {
        booking_id: string;
        caregiver_id: string;
        at: string;
        reason: string;
        points: number;
        violations: string;
      }[]
    >('/bookings/incidents'),
  waive: (id: string, cg: string) =>
    apiRequest(`/bookings/incidents/${id}/${cg}/waive`, { method: 'POST', body: {} }),

  favorites: () => apiRequest<{ id: string; name: string }[]>('/bookings/favorites'),
  favorite: (id: string, add: boolean) =>
    apiRequest<{ id: string; name: string }[]>(
      `/bookings/favorites/${id}/${add ? 'add' : 'remove'}`,
      { method: 'POST', body: {} },
    ),
  free: (id: string) =>
    apiRequest<{ startTime: string; endTime: string }[]>(`/bookings/favorites/${id}/free`),

  preferences: () => apiRequest<PreferencesResponse>('/bookings/preferences'),
  savePreferences: (body: Preferences) =>
    apiRequest<PreferencesResponse>('/bookings/preferences', { method: 'POST', body }),

  quote: (body: CreateBookingInput) =>
    apiRequest<Quote>('/bookings/quote', { method: 'POST', body }),
  billing: (id: string, action: 'refresh' | 'cash' | 'balance' | 'cancel' | 'report') =>
    apiRequest<Booking>('/bookings/' + id + '/billing', { method: 'POST', body: { action } }),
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
  async listAllMine(): Promise<BookingPage> {
    const first = await bookingsApi.listMine({ page: 1, limit: 100 });
    const items = new Map(first.items.map((b) => [b.id, b]));
    for (let page = 2; (page - 1) * first.limit < first.total; page++) {
      const next = await bookingsApi.listMine({ page, limit: first.limit });
      if (!next.items.length) break;
      next.items.forEach((b) => items.set(b.id, b));
    }
    return { ...first, items: [...items.values()] };
  },
  getById: (bookingId: string) => apiRequest<BookingDetail>(`/bookings/${bookingId}`),
  listPendingInvitations: () => apiRequest<Booking[]>('/bookings/invitations/pending'),
  respondToInvitation: (
    bookingId: string,
    accepted = true,
    reason?: string,
    fromBoard = false,
    offerVersion?: number,
  ) =>
    apiRequest<Booking>(`/bookings/${bookingId}/invitation/respond`, {
      method: 'POST',
      body: { accepted, fromBoard, offerVersion, ...(reason ? { reason } : {}) },
    }),
  choice: (id: string, action: 'wait' | 'schedule', startTime?: string) =>
    apiRequest<Booking>(`/bookings/${id}/search-choice`, {
      method: 'POST',
      body: { action, startTime },
    }),
  cancel: (bookingId: string, reason: string) =>
    apiRequest<Booking>(`/bookings/${bookingId}/cancel`, {
      method: 'POST',
      body: { reason },
    }),
  arrive: (bookingId: string, point: { lat: number; lon: number }) =>
    apiRequest<Booking>(`/bookings/${bookingId}/arrive`, { method: 'POST', body: point }),
  checkIn: (bookingId: string) =>
    apiRequest<Booking>(`/bookings/${bookingId}/check-in`, { method: 'POST', body: {} }),
  checkOut: (bookingId: string) =>
    apiRequest<{
      booking: Booking;
      settlement: { caregiverAmount: number; platformAmount: number } | null;
    }>(`/bookings/${bookingId}/check-out`, { method: 'POST', body: {} }),
};
