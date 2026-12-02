export const API_PREFIX = '/api/v1';

export const INTERNAL_KEY_HEADER = 'x-internal-key';
export const REQUEST_ID_HEADER = 'x-request-id';

export const SERVICE_NAMES = {
  API_GATEWAY: 'api-gateway',
  AUTH: 'auth-service',
  PROFILE: 'profile-service',
  CATALOG: 'catalog-service',
  SCHEDULING: 'scheduling-service',
  PAYMENT: 'payment-service',
  NOTIFICATION: 'notification-service',
  BOOKING_PROCESS: 'booking-process-service',
  CARE_RECORD: 'care-record-service',
  EKYC: 'ekyc-service',
} as const;

export type ServiceName = (typeof SERVICE_NAMES)[keyof typeof SERVICE_NAMES];

export const SERVICE_PORTS: Record<ServiceName, number> = {
  [SERVICE_NAMES.API_GATEWAY]: 3000,
  [SERVICE_NAMES.AUTH]: 3001,
  [SERVICE_NAMES.PROFILE]: 3002,
  [SERVICE_NAMES.CATALOG]: 3003,
  [SERVICE_NAMES.SCHEDULING]: 3004,
  [SERVICE_NAMES.PAYMENT]: 3005,
  [SERVICE_NAMES.NOTIFICATION]: 3006,
  [SERVICE_NAMES.BOOKING_PROCESS]: 3007,
  [SERVICE_NAMES.CARE_RECORD]: 3008,
  [SERVICE_NAMES.EKYC]: 3009,
};

export const SERVICE_SCHEMAS = {
  [SERVICE_NAMES.AUTH]: 'auth_db',
  [SERVICE_NAMES.PROFILE]: 'profile_db',
  [SERVICE_NAMES.CATALOG]: 'catalog_db',
  [SERVICE_NAMES.SCHEDULING]: 'scheduling_db',
  [SERVICE_NAMES.PAYMENT]: 'payment_db',
  [SERVICE_NAMES.NOTIFICATION]: 'notification_db',
  [SERVICE_NAMES.BOOKING_PROCESS]: 'booking_db',
  [SERVICE_NAMES.CARE_RECORD]: 'care_record_db',
  [SERVICE_NAMES.EKYC]: 'ekyc_db',
} as const;

export const GATEWAY_ROUTE_PREFIXES: Record<string, ServiceName> = {
  '/auth': SERVICE_NAMES.AUTH,
  '/users': SERVICE_NAMES.AUTH,
  '/patients': SERVICE_NAMES.PROFILE,
  '/caregivers': SERVICE_NAMES.PROFILE,
  '/feedbacks': SERVICE_NAMES.PROFILE,
  '/services': SERVICE_NAMES.CATALOG,
  '/promotions': SERVICE_NAMES.CATALOG,
  '/schedules': SERVICE_NAMES.SCHEDULING,
  '/payments': SERVICE_NAMES.PAYMENT,
  '/wallet': SERVICE_NAMES.PAYMENT,
  '/notifications': SERVICE_NAMES.NOTIFICATION,
  '/messages': SERVICE_NAMES.NOTIFICATION,
  '/bookings': SERVICE_NAMES.BOOKING_PROCESS,
  '/reports': SERVICE_NAMES.BOOKING_PROCESS,
  '/care-records': SERVICE_NAMES.CARE_RECORD,
  '/ekyc': SERVICE_NAMES.EKYC,
};
