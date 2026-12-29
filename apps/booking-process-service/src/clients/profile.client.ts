import { Injectable } from '@nestjs/common';
import { CaregiverCertificateItem, CaregiverStatus, Specialty } from '@app/contracts';
import { InternalHttpClient } from '@app/http-client';

export interface CaregiverIndexItem {
  id: string;
  userId: string;
  major: Specialty;
  department: string;
  experienceYears: number;
  skillsDescription: string;
  certificates: CaregiverCertificateItem[];
  baseAddress: string;
  baseLat: number;
  baseLon: number;
  ratingAvg: number;
  ratingCount: number;
  status: CaregiverStatus;
  updatedAt?: string;
}

export interface CaregiverIndexFeedResponse {
  items: CaregiverIndexItem[];
  count: number;
}

@Injectable()
export class ProfileClient {
  constructor(private readonly httpClient: InternalHttpClient) {}

  private getBaseUrl(): string {
    return (process.env.PROFILE_SERVICE_URL || 'http://127.0.0.1:3002').replace(/\/+$/, '');
  }

  async patient(id: string, token: string) {
    return this.httpClient.request<{ gender?: string; dateOfBirth?: string }>({
      method: 'GET',
      url: this.getBaseUrl() + '/patients/' + id,
      headers: { Authorization: token },
    });
  }
  async workStatus(id: string) {
    return this.httpClient.request<{ status: CaregiverStatus }>({
      method: 'GET',
      url: this.getBaseUrl() + '/internal/caregivers/users/' + id + '/status',
    });
  }
  async fetchCaregiverIndexFeed(updatedSince?: string): Promise<CaregiverIndexFeedResponse> {
    return this.httpClient.request<CaregiverIndexFeedResponse>({
      method: 'GET',
      url: `${this.getBaseUrl()}/internal/caregivers/index-feed`,
      params: updatedSince ? { updatedSince } : undefined,
    });
  }
}
