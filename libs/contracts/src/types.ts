import { MatchMode, Role } from './enums';

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface FieldErrorDetail {
  field: string;
  message: string;
}

export interface ErrorResponseBody {
  statusCode: number;
  code: string;
  message: string;
  details: FieldErrorDetail[];
}

export interface ScoreBreakdown {
  specialty: number;
  distance: number;
  rating: number;
  experience: number;
  total: number;
}

export interface MatchCandidate {
  caregiverId: string;
  distanceKm: number;
  scores: ScoreBreakdown;
}

export interface MatchResult {
  mode: MatchMode;
  candidates: MatchCandidate[];
}

export interface JwtUserPayload {
  sub: string;
  email?: string;
  role: Role;
  iat?: number;
  exp?: number;
}

export interface CaregiverCertificateItem {
  certCode: string;
  certNumber?: string;
  issuingAuthority?: string;
  expiryDate?: string;
  certImage?: string;
  [key: string]: unknown;
}

export interface CertMatchedData {
  fullName: string;
  certNumber: string;
  issueDate: string | null;
  professionalTitle: string | null;
  practiceScope: string | null;
  issuingAuthority: string | null;
  practiceStatus: string | null;
  detailId?: string | null;
}
