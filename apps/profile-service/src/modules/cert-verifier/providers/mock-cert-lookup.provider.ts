import { Injectable } from '@nestjs/common';
import { CertMatchedData } from '@app/contracts';
import { MEDINET_PORTAL_URL } from '../cert-verifier.constants';
import { normalizeCertNumber } from '../cert-verifier.utils';
import { CertLookupOutcome, CertLookupProvider } from './cert-lookup-provider.interface';

const SOURCE_PORTAL = 'MOCK_PORTAL';

const MOCK_RECORDS: Record<string, CertMatchedData> = {
  '000001/HCM-CCHN': {
    fullName: 'PHẠM THỊ BÌNH MINH',
    certNumber: '000001/HCM-CCHN',
    issueDate: '27/03/2012',
    professionalTitle: 'Bác sĩ',
    practiceScope: 'Khám bệnh, chữa bệnh chuyên khoa Nhi.',
    issuingAuthority: 'Sở Y tế TP. Hồ Chí Minh',
    practiceStatus: 'Hoạt động',
  },
  '0016209/BYT-CCHN': {
    fullName: 'TRẦN THỊ LAN',
    certNumber: '0016209/BYT-CCHN',
    issueDate: '22/01/2014',
    professionalTitle: 'Bác sĩ',
    practiceScope: 'Khám bệnh, chữa bệnh chuyên khoa Nội.',
    issuingAuthority: 'Bộ Y tế',
    practiceStatus: 'Hoạt động',
  },
  'MOCK-VALID-DOCTOR': {
    fullName: 'NGUYỄN VĂN AN',
    certNumber: 'MOCK-VALID-DOCTOR',
    issueDate: '15/06/2020',
    professionalTitle: 'Bác sĩ',
    practiceScope: 'Khám bệnh, chữa bệnh đa khoa.',
    issuingAuthority: 'Bộ Y tế',
    practiceStatus: 'Hoạt động',
  },
  'MOCK-VALID-NURSE': {
    fullName: 'LÊ THỊ BÌNH',
    certNumber: 'MOCK-VALID-NURSE',
    issueDate: '10/08/2021',
    professionalTitle: 'Điều dưỡng',
    practiceScope: 'Thực hiện kỹ thuật chuyên môn điều dưỡng.',
    issuingAuthority: 'Sở Y tế TP. Hồ Chí Minh',
    practiceStatus: 'Hoạt động',
  },
};

@Injectable()
export class MockCertLookupProvider implements CertLookupProvider {
  readonly name = SOURCE_PORTAL;

  async lookup(certNumber: string): Promise<CertLookupOutcome> {
    const normalized = normalizeCertNumber(certNumber);

    if (normalized === 'MOCK-CAPTCHA') {
      return {
        kind: 'CAPTCHA_OR_BLOCKED',
        sourcePortal: SOURCE_PORTAL,
        portalUrl: MEDINET_PORTAL_URL,
        reason: 'Cổng tra cứu yêu cầu xác thực CAPTCHA (mock)',
      };
    }

    if (normalized === 'MOCK-ERROR') {
      return {
        kind: 'TRANSIENT_ERROR',
        sourcePortal: SOURCE_PORTAL,
        portalUrl: MEDINET_PORTAL_URL,
        reason: 'Lỗi kết nối cổng tra cứu (mock)',
      };
    }

    const found = MOCK_RECORDS[normalized];
    if (found) {
      return {
        kind: 'FOUND',
        sourcePortal: SOURCE_PORTAL,
        portalUrl: MEDINET_PORTAL_URL,
        data: found,
      };
    }

    return {
      kind: 'NOT_FOUND',
      sourcePortal: SOURCE_PORTAL,
      portalUrl: MEDINET_PORTAL_URL,
    };
  }
}
