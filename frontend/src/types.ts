export type Role = 'CUSTOMER' | 'CAREGIVER' | 'ADMIN';
export type Specialty = 'DOCTOR' | 'NURSE' | 'THERAPIST' | 'CAREGIVER';
export type CaregiverStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'PAUSED' | 'SUSPENDED';
export type EkycStatus = 'UNVERIFIED' | 'PENDING' | 'VERIFIED' | 'REJECTED';

export interface EkycVerification {
  id: string | null;
  userId: string;
  idNumber: string | null;
  fullName: string | null;
  dateOfBirth: string | null;
  address: string | null;
  issueDate: string | null;
  issuePlace: string | null;
  livenessChallenges: string[];
  provider: string | null;
  livenessScore: number | null;
  faceMatchScore: number | null;
  status: EkycStatus;
  failureReason: string | null;
  reviewReason: string | null;
  verifiedAt: string | null;
  updatedAt: string | null;
}

export interface CccdOcrResult {
  idNumber: string | null;
  fullName: string | null;
  dateOfBirth: string | null;
  address: string | null;
  issueDate: string | null;
  issuePlace: string | null;
  ocrSource: 'qr' | 'ocr' | 'qr+ocr' | 'partial';
  warnings: string[];
}

export interface AdminEkycVerification extends EkycVerification {
  frontImage: string;
  backImage: string;
  selfieImage: string;
  ocrSnapshot: CccdOcrResult | null;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface User {
  id: string;
  email: string;
  phone: string;
  fullName: string | null;
  avatarUrl: string | null;
  role: Role;
  status: string;
  statusReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CareService {
  id: string;
  code: string;
  name: string;
  description: string | null;
  requiredCertCode: string;
  unitPrice: number;
  unitType: string;
  minDurationHours: number;
  cancellationPolicy: Record<string, unknown>;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Promotion {
  id: string;
  code: string;
  name: string;
  discountType: 'PERCENT' | 'FIXED' | string;
  discountValue: number;
  startAt: string | null;
  endAt: string | null;
  isActive: boolean;
}

export interface Patient {
  id: string;
  customerId: string;
  fullName: string;
  relationship: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  underlyingConditions: string | null;
  allergies: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CaregiverCertificate {
  certCode: string;
  certNumber?: string;
  expiryDate?: string;
}

export interface CaregiverProfile {
  id: string;
  userId: string;
  major: Specialty;
  department: string;
  experienceYears: number;
  skillsDescription: string;
  certificates: CaregiverCertificate[];
  baseAddress: string;
  baseLat: number;
  baseLon: number;
  ratingAvg: number;
  ratingCount: number;
  status: CaregiverStatus;
  approvalReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export const SPECIALTY_LABELS: Record<Specialty, string> = {
  DOCTOR: 'Bác sĩ',
  NURSE: 'Điều dưỡng',
  THERAPIST: 'Vật lý trị liệu',
  CAREGIVER: 'Chăm sóc viên',
};

export const ROLE_LABELS: Record<Role, string> = {
  CUSTOMER: 'Khách hàng',
  CAREGIVER: 'Nhân viên chăm sóc',
  ADMIN: 'Quản trị viên',
};

export const UNIT_TYPE_LABELS: Record<string, string> = {
  HOUR: 'giờ',
  SHIFT: 'ca',
  SESSION: 'buổi',
};

export function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat('vi-VN').format(amount)} đ`;
}
