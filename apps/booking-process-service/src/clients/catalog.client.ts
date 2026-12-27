import { Injectable } from '@nestjs/common';
import { InternalHttpClient } from '@app/http-client';

export interface CatalogServiceItem {
  id: string;
  code: string;
  name: string;
  requiredCertCode: string;
  unitPrice: number;
  unitType: string;
  minDurationHours: number;
  isActive: boolean;
}

export interface CatalogPromotionItem {
  oncePerCustomer?: boolean;
  id: string;
  code: string;
  name: string;
  discountType: 'PERCENT' | 'FIXED';
  discountValue: number;
  isActive: boolean;
}

@Injectable()
export class CatalogClient {
  constructor(private readonly httpClient: InternalHttpClient) {}

  private getBaseUrl(): string {
    return (process.env.CATALOG_SERVICE_URL || 'http://127.0.0.1:3003').replace(/\/+$/, '');
  }

  async getServiceById(serviceId: string): Promise<CatalogServiceItem> {
    return this.httpClient.request<CatalogServiceItem>({
      method: 'GET',
      url: `${this.getBaseUrl()}/services/${serviceId}`,
    });
  }

  async validatePromotion(
    code: string,
    authorizationHeader?: string,
  ): Promise<CatalogPromotionItem> {
    return this.httpClient.request<CatalogPromotionItem>({
      method: 'GET',
      url: `${this.getBaseUrl()}/promotions/validate`,
      params: { code },
      headers: authorizationHeader ? { Authorization: authorizationHeader } : undefined,
    });
  }
}
