import { CertMatchedData } from '@app/contracts';

export const CERT_LOOKUP_PROVIDER_TOKEN = 'CERT_LOOKUP_PROVIDER_TOKEN';

export type CertLookupOutcome =
  | {
      kind: 'FOUND';
      sourcePortal: string;
      portalUrl: string;
      data: CertMatchedData;
    }
  | {
      kind: 'NOT_FOUND';
      sourcePortal: string;
      portalUrl: string;
    }
  | {
      kind: 'CAPTCHA_OR_BLOCKED';
      sourcePortal: string;
      portalUrl: string;
      reason: string;
    }
  | {
      kind: 'TRANSIENT_ERROR';
      sourcePortal: string;
      portalUrl: string;
      reason: string;
    };

export interface CertLookupProvider {
  readonly name: string;
  lookup(
    certNumber: string,
    options?: { issuingAuthority?: string | null },
  ): Promise<CertLookupOutcome>;
}
