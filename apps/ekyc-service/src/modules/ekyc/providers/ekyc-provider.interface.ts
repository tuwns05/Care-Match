import { EkycStatus } from '@app/contracts';
import { CccdOcrResult } from './cccd-ocr.service';
import { FaceMatchResult } from './face-match.service';

export const EKYC_PROVIDER_TOKEN = Symbol('EKYC_PROVIDER_TOKEN');

export interface EkycVerifyInput {
  idNumber: string;
  fullName: string;
  dateOfBirth: string;
  address: string;
  issueDate: string;
  issuePlace: string;
  frontImage: string;
  backImage: string;
  selfieImage: string;
  livenessScore: number;
  ocrResult: CccdOcrResult;
  faceMatch: FaceMatchResult;
}

export interface EkycVerifyResult {
  provider: string;
  status: EkycStatus;
  livenessScore: number;
  faceMatchScore: number;
  failureReason: string | null;
  reviewReason: string | null;
}

export interface EkycProvider {
  readonly name: string;
  verify(input: EkycVerifyInput): Promise<EkycVerifyResult>;
}
