import type { CccdOcrResult, EkycVerification } from '../types';
import { apiRequest } from './client';

export interface SubmitEkycInput {
  idNumber: string;
  fullName: string;
  dateOfBirth: string;
  address: string;
  issueDate: string;
  issuePlace: string;
  frontImage: string;
  backImage: string;
  selfieImage: string;
  livenessChallenges: string[];
}

export const ekycApi = {
  getMe: () => apiRequest<EkycVerification>('/ekyc/me'),

  ocr: (body: { frontImage: string; backImage: string }) =>
    apiRequest<CccdOcrResult>('/ekyc/ocr', { method: 'POST', body }),

  verify: (body: SubmitEkycInput) =>
    apiRequest<EkycVerification>('/ekyc/verify', { method: 'POST', body }),
};
