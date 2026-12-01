import { SERVICE_NAMES, ServiceName } from '@app/contracts';

export interface RouteEntry {
  prefix: string;
  service: ServiceName;
  envUrlKey: string;
  defaultBaseUrl: string;
}

export const GATEWAY_ROUTE_TABLE: RouteEntry[] = [
  {
    prefix: '/auth',
    service: SERVICE_NAMES.AUTH,
    envUrlKey: 'AUTH_SERVICE_URL',
    defaultBaseUrl: 'http://127.0.0.1:3001',
  },
  {
    prefix: '/users',
    service: SERVICE_NAMES.AUTH,
    envUrlKey: 'AUTH_SERVICE_URL',
    defaultBaseUrl: 'http://127.0.0.1:3001',
  },
  {
    prefix: '/patients',
    service: SERVICE_NAMES.PROFILE,
    envUrlKey: 'PROFILE_SERVICE_URL',
    defaultBaseUrl: 'http://127.0.0.1:3002',
  },
  {
    prefix: '/caregivers',
    service: SERVICE_NAMES.PROFILE,
    envUrlKey: 'PROFILE_SERVICE_URL',
    defaultBaseUrl: 'http://127.0.0.1:3002',
  },
  {
    prefix: '/feedbacks',
    service: SERVICE_NAMES.PROFILE,
    envUrlKey: 'PROFILE_SERVICE_URL',
    defaultBaseUrl: 'http://127.0.0.1:3002',
  },
  {
    prefix: '/services',
    service: SERVICE_NAMES.CATALOG,
    envUrlKey: 'CATALOG_SERVICE_URL',
    defaultBaseUrl: 'http://127.0.0.1:3003',
  },
  {
    prefix: '/promotions',
    service: SERVICE_NAMES.CATALOG,
    envUrlKey: 'CATALOG_SERVICE_URL',
    defaultBaseUrl: 'http://127.0.0.1:3003',
  },
  {
    prefix: '/schedules',
    service: SERVICE_NAMES.SCHEDULING,
    envUrlKey: 'SCHEDULING_SERVICE_URL',
    defaultBaseUrl: 'http://127.0.0.1:3004',
  },
  {
    prefix: '/payments',
    service: SERVICE_NAMES.PAYMENT,
    envUrlKey: 'PAYMENT_SERVICE_URL',
    defaultBaseUrl: 'http://127.0.0.1:3005',
  },
  {
    prefix: '/wallet',
    service: SERVICE_NAMES.PAYMENT,
    envUrlKey: 'PAYMENT_SERVICE_URL',
    defaultBaseUrl: 'http://127.0.0.1:3005',
  },
  {
    prefix: '/notifications',
    service: SERVICE_NAMES.NOTIFICATION,
    envUrlKey: 'NOTIFICATION_SERVICE_URL',
    defaultBaseUrl: 'http://127.0.0.1:3006',
  },
  {
    prefix: '/messages',
    service: SERVICE_NAMES.NOTIFICATION,
    envUrlKey: 'NOTIFICATION_SERVICE_URL',
    defaultBaseUrl: 'http://127.0.0.1:3006',
  },
  {
    prefix: '/bookings',
    service: SERVICE_NAMES.BOOKING_PROCESS,
    envUrlKey: 'BOOKING_PROCESS_SERVICE_URL',
    defaultBaseUrl: 'http://127.0.0.1:3007',
  },
  {
    prefix: '/reports',
    service: SERVICE_NAMES.BOOKING_PROCESS,
    envUrlKey: 'BOOKING_PROCESS_SERVICE_URL',
    defaultBaseUrl: 'http://127.0.0.1:3007',
  },
  {
    prefix: '/care-records',
    service: SERVICE_NAMES.CARE_RECORD,
    envUrlKey: 'CARE_RECORD_SERVICE_URL',
    defaultBaseUrl: 'http://127.0.0.1:3008',
  },
  {
    prefix: '/ekyc',
    service: SERVICE_NAMES.EKYC,
    envUrlKey: 'EKYC_SERVICE_URL',
    defaultBaseUrl: 'http://127.0.0.1:3009',
  },
];

export function resolveDownstreamRoute(
  strippedPath: string,
): { baseUrl: string; targetPath: string; entry: RouteEntry } | null {
  for (const entry of GATEWAY_ROUTE_TABLE) {
    if (strippedPath === entry.prefix || strippedPath.startsWith(`${entry.prefix}/`)) {
      const baseUrl = (process.env[entry.envUrlKey] || entry.defaultBaseUrl).replace(/\/+$/, '');
      return {
        baseUrl,
        targetPath: strippedPath,
        entry,
      };
    }
  }
  return null;
}
