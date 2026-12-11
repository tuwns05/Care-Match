import { Injectable, Logger } from '@nestjs/common';
import axios, { AxiosError } from 'axios';
import { MEDINET_PORTAL_URL, MEDINET_SEARCH_ENDPOINT } from '../cert-verifier.constants';
import {
  findExactCertMatch,
  normalizeCertNumber,
  parseMedinetHtml,
  stripHtmlTags,
} from '../cert-verifier.utils';
import { CertLookupOutcome, CertLookupProvider } from './cert-lookup-provider.interface';

const SOURCE_PORTAL = 'HCMC_MEDINET';
export const MEDINET_SEARCH_PAGE_URL = 'https://tracuu.medinet.org.vn/tim-kiem-nang-cao';
const MEDINET_DETAIL_ENDPOINT = 'https://tracuu.medinet.org.vn/chungchihanhngheydetail';
const CAPTCHA_PATTERN = /captcha|recaptcha|g-recaptcha|cf-turnstile|hcaptcha|verify you are human/i;

export interface MedinetWorkplaceItem {
  facility: string;
  position: string | null;
  department: string | null;
  startDate: string | null;
  endDate: string | null;
  schedule: string | null;
  address: string | null;
}

export interface MedinetPortalDetail {
  sourcePortal: string;
  searchPageUrl: string;
  fields: Array<{ label: string; value: string }>;
  workplaces: MedinetWorkplaceItem[];
}

export function parseMedinetDetailHtml(html: string): {
  fields: Array<{ label: string; value: string }>;
  workplaces: MedinetWorkplaceItem[];
} {
  const fields: Array<{ label: string; value: string }> = [];
  const fieldRegex =
    /<div class="form-group">\s*<label[^>]*>([\s\S]*?)<\/label>\s*<p class="form-control">([\s\S]*?)<\/p>\s*<\/div>/gi;

  let m: RegExpExecArray | null;
  while ((m = fieldRegex.exec(html)) !== null) {
    const label = stripHtmlTags(m[1]).replace(/:$/, '').trim();
    const value = stripHtmlTags(m[2]).trim();
    if (label && value) {
      fields.push({ label, value });
    }
  }

  const workplaces: MedinetWorkplaceItem[] = [];
  const tbodyMatch = html.match(/<tbody>([\s\S]*?)<\/tbody>/i);
  if (tbodyMatch) {
    const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    let rm: RegExpExecArray | null;
    while ((rm = rowRegex.exec(tbodyMatch[1])) !== null) {
      const cells = [...rm[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => c[1]);
      if (cells.length >= 6) {
        const unitCell = cells[1];
        const divs = [...unitCell.matchAll(/<div[^>]*>([\s\S]*?)<\/div>/gi)].map((d) =>
          stripHtmlTags(d[1]),
        );
        const facility = divs[0] || stripHtmlTags(unitCell);
        const position = divs[1]?.replace(/^Vị trí:\s*/i, '').trim() || null;
        const department = divs[2]?.replace(/^Khoa:\s*/i, '').trim() || null;

        workplaces.push({
          facility,
          position,
          department,
          startDate: stripHtmlTags(cells[2]) || null,
          endDate: stripHtmlTags(cells[3]) || null,
          schedule: stripHtmlTags(cells[4]) || null,
          address: stripHtmlTags(cells[5]) || null,
        });
      }
    }
  }

  return { fields, workplaces };
}

@Injectable()
export class MedinetCertLookupProvider implements CertLookupProvider {
  readonly name = SOURCE_PORTAL;
  private readonly logger = new Logger(MedinetCertLookupProvider.name);

  async lookup(certNumber: string): Promise<CertLookupOutcome> {
    const normalized = normalizeCertNumber(certNumber);
    const timeoutMs = Number(process.env.CERT_VERIFIER_TIMEOUT_MS || 10000);

    try {
      const response = await axios.post<string>(
        MEDINET_SEARCH_ENDPOINT,
        {
          key_word: normalized,
          checked: true,
          page: 1,
          results_per_page: 10,
        },
        {
          timeout: timeoutMs,
          responseType: 'text',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': 'Mozilla/5.0 (compatible; CareMatchCertVerifier/1.0)',
            Origin: MEDINET_PORTAL_URL.replace(/\/$/, ''),
            Referer: MEDINET_PORTAL_URL,
          },
          validateStatus: () => true,
        },
      );

      const status = response.status;
      const body = typeof response.data === 'string' ? response.data : String(response.data ?? '');

      if (status === 403 || status === 429) {
        return {
          kind: 'CAPTCHA_OR_BLOCKED',
          sourcePortal: SOURCE_PORTAL,
          portalUrl: MEDINET_PORTAL_URL,
          reason: `Cổng tra cứu từ chối hoặc giới hạn truy cập (HTTP ${status})`,
        };
      }

      if (status >= 500 || status === 408) {
        return {
          kind: 'TRANSIENT_ERROR',
          sourcePortal: SOURCE_PORTAL,
          portalUrl: MEDINET_PORTAL_URL,
          reason: `Cổng tra cứu gặp lỗi tạm thời (HTTP ${status})`,
        };
      }

      if (status !== 200) {
        return {
          kind: 'TRANSIENT_ERROR',
          sourcePortal: SOURCE_PORTAL,
          portalUrl: MEDINET_PORTAL_URL,
          reason: `Phản hồi không mong đợi từ cổng tra cứu (HTTP ${status})`,
        };
      }

      if (CAPTCHA_PATTERN.test(body)) {
        return {
          kind: 'CAPTCHA_OR_BLOCKED',
          sourcePortal: SOURCE_PORTAL,
          portalUrl: MEDINET_PORTAL_URL,
          reason: 'Cổng tra cứu yêu cầu xác thực CAPTCHA, cần Admin kiểm tra thủ công',
        };
      }

      const records = parseMedinetHtml(body);
      const exact = findExactCertMatch(records, normalized);
      if (exact) {
        return {
          kind: 'FOUND',
          sourcePortal: SOURCE_PORTAL,
          portalUrl: MEDINET_SEARCH_PAGE_URL,
          data: exact,
        };
      }

      return {
        kind: 'NOT_FOUND',
        sourcePortal: SOURCE_PORTAL,
        portalUrl: MEDINET_SEARCH_PAGE_URL,
      };
    } catch (error) {
      const axiosErr = error as AxiosError;
      const reason = axiosErr?.message || 'Lỗi kết nối tới cổng tra cứu chứng chỉ';
      this.logger.warn(`Medinet lookup failed for ${normalized}: ${reason}`);
      return {
        kind: 'TRANSIENT_ERROR',
        sourcePortal: SOURCE_PORTAL,
        portalUrl: MEDINET_SEARCH_PAGE_URL,
        reason,
      };
    }
  }

  async fetchDetail(detailId: string): Promise<MedinetPortalDetail | null> {
    if (!detailId) return null;
    const timeoutMs = Number(process.env.CERT_VERIFIER_TIMEOUT_MS || 10000);
    try {
      const response = await axios.post<string>(
        MEDINET_DETAIL_ENDPOINT,
        { check: detailId },
        {
          timeout: timeoutMs,
          responseType: 'text',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': 'Mozilla/5.0 (compatible; CareMatchCertVerifier/1.0)',
            Origin: MEDINET_PORTAL_URL.replace(/\/$/, ''),
            Referer: MEDINET_PORTAL_URL,
          },
          validateStatus: () => true,
        },
      );
      if (response.status !== 200 || typeof response.data !== 'string') {
        return null;
      }
      const parsed = parseMedinetDetailHtml(response.data);
      return {
        sourcePortal: SOURCE_PORTAL,
        searchPageUrl: MEDINET_SEARCH_PAGE_URL,
        fields: parsed.fields,
        workplaces: parsed.workplaces,
      };
    } catch (error) {
      this.logger.warn(
        `Medinet detail fetch failed for ${detailId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  }
}
