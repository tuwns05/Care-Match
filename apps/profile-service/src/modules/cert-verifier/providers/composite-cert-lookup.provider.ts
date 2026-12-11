import { Injectable } from '@nestjs/common';
import { normalizeCertNumber, normalizeVietnameseName } from '../cert-verifier.utils';
import { CertLookupOutcome, CertLookupProvider } from './cert-lookup-provider.interface';
import { HanoiCertLookupProvider } from './hanoi-cert-lookup.provider';
import { MedinetCertLookupProvider } from './medinet-cert-lookup.provider';

@Injectable()
export class CompositeCertLookupProvider implements CertLookupProvider {
  readonly name = 'AUTO_PORTALS';

  constructor(
    private readonly hanoiProvider: HanoiCertLookupProvider,
    private readonly medinetProvider: MedinetCertLookupProvider,
  ) {}

  async lookup(
    certNumber: string,
    options?: { issuingAuthority?: string | null },
  ): Promise<CertLookupOutcome> {
    const normalized = normalizeCertNumber(certNumber);
    const authorityNorm = normalizeVietnameseName(options?.issuingAuthority || '');

    const isHanoiHint =
      /\/HNO-/.test(normalized) ||
      /\/HN-/.test(normalized) ||
      authorityNorm.includes('ha noi');
    const isMedinetHint =
      /\/(HCM|BRVT|BDU)-/.test(normalized) ||
      authorityNorm.includes('ho chi minh') ||
      authorityNorm.includes('hcm') ||
      authorityNorm.includes('ba ria') ||
      authorityNorm.includes('vung tau') ||
      authorityNorm.includes('binh duong');

    const providers: CertLookupProvider[] = isHanoiHint
      ? [this.hanoiProvider, this.medinetProvider]
      : isMedinetHint
        ? [this.medinetProvider, this.hanoiProvider]
        : [this.medinetProvider, this.hanoiProvider];

    let lastNotFound: CertLookupOutcome | null = null;
    let firstBlockedOrError: CertLookupOutcome | null = null;

    for (const provider of providers) {
      const outcome = await provider.lookup(normalized, options);
      if (outcome.kind === 'FOUND') {
        return outcome;
      }
      if (outcome.kind === 'NOT_FOUND') {
        lastNotFound = outcome;
      } else if (!firstBlockedOrError) {
        firstBlockedOrError = outcome;
      }
    }

    if (firstBlockedOrError) {
      return firstBlockedOrError;
    }

    return (
      lastNotFound ?? {
        kind: 'NOT_FOUND',
        sourcePortal: this.name,
        portalUrl: 'https://tracuu.medinet.org.vn/',
      }
    );
  }
}
