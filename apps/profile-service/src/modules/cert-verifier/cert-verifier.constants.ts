export const CERT_VERIFICATION_QUEUE = 'cert-verification';

export const CERT_CACHE_FOUND_TTL_SEC = 24 * 60 * 60; // 24 hours
export const CERT_CACHE_NOT_FOUND_TTL_SEC = 5 * 60; // 5 minutes
export const CERT_CHECKING_STALE_MS = 5 * 60 * 1000; // 5 minutes
export const CERT_STALE_SWEEP_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

export const CERT_JOB_ATTEMPTS = 3;
export const CERT_JOB_BACKOFF_DELAY_MS = 5000; // BullMQ exponential: 5s -> 10s -> 20s

export const MEDINET_PORTAL_URL = 'https://tracuu.medinet.org.vn/';
export const MEDINET_SEARCH_ENDPOINT = 'https://tracuu.medinet.org.vn/chungchihanhnghey';
export const MOH_PORTAL_URL = 'https://qlhanhnghekcb.gov.vn/';

export const CERT_CACHE_REDIS_TOKEN = 'CERT_CACHE_REDIS_CLIENT';

export interface CertVerificationJobData {
  verificationId: string;
  caregiverId: string;
  userId: string;
  certNumber: string;
  normalizedCertNumber: string;
  issuingAuthority?: string | null;
  forceRefresh?: boolean;
}
