import { Injectable, Logger } from '@nestjs/common';
import axios, { AxiosError } from 'axios';
import { CertMatchedData } from '@app/contracts';
import { findExactCertMatch, normalizeCertNumber } from '../cert-verifier.utils';
import { CertLookupOutcome, CertLookupProvider } from './cert-lookup-provider.interface';

const SOURCE_PORTAL = 'HANOI_SUCKHOETHUDO';
export const HANOI_PORTAL_URL = 'https://suckhoethudo.vn/data-lookup';
const HANOI_SEARCH_ENDPOINT = 'https://suckhoethudo.vn/api/datasets/cchn/records';

export function buildHanoiDirectRecordUrl(certNumber: string): string {
  return `${HANOI_SEARCH_ENDPOINT}?page=1&limit=10&search=${encodeURIComponent(certNumber)}`;
}

interface HanoiRecordItem {
  id?: string | number;
  data?: Record<string, unknown>;
}

interface HanoiSearchResponse {
  success?: boolean;
  data?: HanoiRecordItem[];
}

function readStringField(obj: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return null;
}

@Injectable()
export class HanoiCertLookupProvider implements CertLookupProvider {
  readonly name = SOURCE_PORTAL;
  private readonly logger = new Logger(HanoiCertLookupProvider.name);

  async lookup(certNumber: string): Promise<CertLookupOutcome> {
    const normalized = normalizeCertNumber(certNumber);
    const timeoutMs = Number(process.env.CERT_VERIFIER_TIMEOUT_MS || 10000);

    try {
      const response = await axios.get<HanoiSearchResponse>(HANOI_SEARCH_ENDPOINT, {
        params: {
          page: 1,
          limit: 10,
          search: normalized,
        },
        timeout: timeoutMs,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Mozilla/5.0 (compatible; CareMatchCertVerifier/1.0)',
          Referer: 'https://suckhoethudo.vn/',
        },
        validateStatus: () => true,
      });

      const status = response.status;
      if (status === 403 || status === 429) {
        return {
          kind: 'CAPTCHA_OR_BLOCKED',
          sourcePortal: SOURCE_PORTAL,
          portalUrl: HANOI_PORTAL_URL,
          reason: `Cổng Sở Y tế Hà Nội từ chối hoặc giới hạn truy cập (HTTP ${status})`,
        };
      }

      if (status >= 500 || status === 408) {
        return {
          kind: 'TRANSIENT_ERROR',
          sourcePortal: SOURCE_PORTAL,
          portalUrl: HANOI_PORTAL_URL,
          reason: `Cổng Sở Y tế Hà Nội gặp lỗi tạm thời (HTTP ${status})`,
        };
      }

      if (status !== 200 || !response.data || typeof response.data !== 'object') {
        return {
          kind: 'TRANSIENT_ERROR',
          sourcePortal: SOURCE_PORTAL,
          portalUrl: HANOI_PORTAL_URL,
          reason: `Phản hồi không mong đợi từ cổng Sở Y tế Hà Nội (HTTP ${status})`,
        };
      }

      const rawItems = Array.isArray(response.data.data) ? response.data.data : [];
      const records: CertMatchedData[] = [];

      for (const item of rawItems) {
        const d = item?.data;
        if (!d || typeof d !== 'object') continue;
        const foundCertNumber = readStringField(d, [
          'Số chứng chỉ',
          'Số giấy phép',
          'Chứng chỉ hành nghề',
        ]);
        const fullName = readStringField(d, ['Họ và tên', 'Tên', 'Người hành nghề']);
        if (!foundCertNumber || !fullName) continue;

        records.push({
          fullName,
          certNumber: foundCertNumber,
          issueDate: readStringField(d, ['Ngày cấp', 'Ngày cấp GPs']),
          professionalTitle: readStringField(d, ['Văn bằng chuyên môn', 'Chức danh chuyên môn']),
          practiceScope: readStringField(d, [
            'Phạm vi hành nghề',
            'Phạm vi hoạt động chuyên môn',
          ]),
          issuingAuthority:
            readStringField(d, ['Nơi cấp', 'Cơ quan cấp']) || 'Sở Y tế TP. Hà Nội',
          practiceStatus: readStringField(d, ['Tình trạng', 'Trạng thái']),
          detailId: item.id != null ? String(item.id) : null,
        });
      }

      const exact = findExactCertMatch(records, normalized);
      if (exact) {
        return {
          kind: 'FOUND',
          sourcePortal: SOURCE_PORTAL,
          portalUrl: HANOI_PORTAL_URL,
          data: exact,
        };
      }

      return {
        kind: 'NOT_FOUND',
        sourcePortal: SOURCE_PORTAL,
        portalUrl: HANOI_PORTAL_URL,
      };
    } catch (error) {
      const axiosErr = error as AxiosError;
      const reason = axiosErr?.message || 'Lỗi kết nối tới cổng Sở Y tế Hà Nội';
      this.logger.warn(`Hanoi suckhoethudo lookup failed for ${normalized}: ${reason}`);
      return {
        kind: 'TRANSIENT_ERROR',
        sourcePortal: SOURCE_PORTAL,
        portalUrl: HANOI_PORTAL_URL,
        reason,
      };
    }
  }
}
