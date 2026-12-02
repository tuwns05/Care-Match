import { InjectQueue } from '@nestjs/bullmq';
import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { In, LessThan, Not, Repository } from 'typeorm';
import {
  CaregiverCertificateItem,
  CertMatchedData,
  CertVerificationStatus,
} from '@app/contracts';
import { CaregiverEntity } from '../caregivers/entities/caregiver.entity';
import { CertificateVerificationEntity } from '../caregivers/entities/certificate-verification.entity';
import { CertIdentityClient } from './cert-identity.client';
import {
  CERT_CACHE_FOUND_TTL_SEC,
  CERT_CACHE_NOT_FOUND_TTL_SEC,
  CERT_CACHE_REDIS_TOKEN,
  CERT_CHECKING_STALE_MS,
  CERT_JOB_ATTEMPTS,
  CERT_JOB_BACKOFF_DELAY_MS,
  CERT_STALE_SWEEP_INTERVAL_MS,
  CERT_VERIFICATION_QUEUE,
  CertVerificationJobData,
  MEDINET_PORTAL_URL,
} from './cert-verifier.constants';
import {
  hasSpecialtyWarning,
  namesMatch,
  normalizeCertNumber,
} from './cert-verifier.utils';
import {
  CERT_LOOKUP_PROVIDER_TOKEN,
  CertLookupOutcome,
  CertLookupProvider,
} from './providers/cert-lookup-provider.interface';
import {
  buildHanoiDirectRecordUrl,
  HANOI_PORTAL_URL,
} from './providers/hanoi-cert-lookup.provider';
import {
  MEDINET_SEARCH_PAGE_URL,
  MedinetCertLookupProvider,
  MedinetWorkplaceItem,
} from './providers/medinet-cert-lookup.provider';

export interface CertPortalLiveDetail {
  sourcePortal: string;
  certNumber: string;
  searchPageUrl: string;
  directRecordUrl: string | null;
  fields: Array<{ label: string; value: string }>;
  workplaces: MedinetWorkplaceItem[];
}

export class TransientCertLookupError extends Error {
  constructor(
    message: string,
    public readonly sourcePortal: string,
    public readonly portalUrl: string,
  ) {
    super(message);
    this.name = 'TransientCertLookupError';
  }
}

export interface EnqueuedVerificationInfo {
  verificationId: string;
  jobId: string;
  certNumber: string;
  status: CertVerificationStatus;
  reused: boolean;
}

interface CachedLookupPayload {
  kind: 'FOUND' | 'NOT_FOUND';
  sourcePortal: string;
  portalUrl: string;
  data?: CertMatchedData;
}

@Injectable()
export class CertVerifierService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CertVerifierService.name);
  private staleSweepTimer: NodeJS.Timeout | null = null;

  constructor(
    @InjectRepository(CertificateVerificationEntity)
    private readonly verificationRepo: Repository<CertificateVerificationEntity>,
    @InjectRepository(CaregiverEntity)
    private readonly caregiverRepo: Repository<CaregiverEntity>,
    @InjectQueue(CERT_VERIFICATION_QUEUE)
    private readonly certQueue: Queue<CertVerificationJobData>,
    @Inject(CERT_LOOKUP_PROVIDER_TOKEN)
    private readonly lookupProvider: CertLookupProvider,
    private readonly identityClient: CertIdentityClient,
    @Optional()
    @Inject(CERT_CACHE_REDIS_TOKEN)
    private readonly redisCache?: Redis | null,
    @Optional()
    private readonly medinetProvider?: MedinetCertLookupProvider,
  ) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    this.staleSweepTimer = setInterval(() => {
      void this.expireStaleCheckingVerifications().catch((err) => {
        this.logger.warn(
          `Stale verification sweep failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      });
    }, CERT_STALE_SWEEP_INTERVAL_MS);
    this.staleSweepTimer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.staleSweepTimer) {
      clearInterval(this.staleSweepTimer);
      this.staleSweepTimer = null;
    }
    if (this.redisCache) {
      try {
        this.redisCache.disconnect();
      } catch {
        // Ignore disconnect errors on shutdown
      }
    }
  }

  extractVerifiableCertificates(
    certificates: Record<string, unknown>[] | null | undefined,
  ): Array<{
    certCode: string | null;
    certNumber: string;
    normalizedCertNumber: string;
    issuingAuthority: string | null;
  }> {
    if (!Array.isArray(certificates)) {
      return [];
    }

    const seen = new Set<string>();
    const items: Array<{
      certCode: string | null;
      certNumber: string;
      normalizedCertNumber: string;
      issuingAuthority: string | null;
    }> = [];

    for (const raw of certificates as CaregiverCertificateItem[]) {
      const certNumber = typeof raw?.certNumber === 'string' ? raw.certNumber.trim() : '';
      if (!certNumber) {
        continue;
      }
      const normalizedCertNumber = normalizeCertNumber(certNumber);
      if (!normalizedCertNumber || seen.has(normalizedCertNumber)) {
        continue;
      }
      seen.add(normalizedCertNumber);
      items.push({
        certCode: typeof raw.certCode === 'string' && raw.certCode.trim() ? raw.certCode.trim() : null,
        certNumber,
        normalizedCertNumber,
        issuingAuthority:
          typeof raw.issuingAuthority === 'string' && raw.issuingAuthority.trim()
            ? raw.issuingAuthority.trim()
            : null,
      });
    }

    return items;
  }

  async syncAndEnqueueForCaregiver(
    caregiver: CaregiverEntity,
    options: { forceRefresh?: boolean; onlyMissingOrChanged?: boolean } = {},
  ): Promise<EnqueuedVerificationInfo[]> {
    const verifiable = this.extractVerifiableCertificates(caregiver.certificates);
    const activeNormalizedNumbers = verifiable.map((v) => v.normalizedCertNumber);

    // Delete old verification results for removed/changed certNumbers
    if (activeNormalizedNumbers.length === 0) {
      await this.verificationRepo.delete({ caregiverId: caregiver.id });
      return [];
    }

    await this.verificationRepo.delete({
      caregiverId: caregiver.id,
      normalizedCertNumber: Not(In(activeNormalizedNumbers)),
    });

    const latestByCert = await this.getLatestMapForCaregiver(caregiver.id);
    const now = Date.now();
    const results: EnqueuedVerificationInfo[] = [];

    for (const cert of verifiable) {
      const existing = latestByCert.get(cert.normalizedCertNumber);

      if (existing) {
        if (existing.status === CertVerificationStatus.CHECKING) {
          const ageMs = now - new Date(existing.createdAt).getTime();
          if (ageMs < CERT_CHECKING_STALE_MS) {
            results.push({
              verificationId: existing.id,
              jobId: existing.id,
              certNumber: cert.certNumber,
              status: CertVerificationStatus.CHECKING,
              reused: true,
            });
            continue;
          }

          // Stale CHECKING (> 5 minutes) -> mark expired and allow re-check
          existing.status = CertVerificationStatus.UNABLE_TO_CHECK;
          existing.errorMessage = 'Quá thời gian xử lý (hết hạn kiểm tra sau 5 phút)';
          existing.checkedAt = new Date();
          await this.verificationRepo.save(existing);
        } else if (options.onlyMissingOrChanged) {
          // Existing completed check for unchanged certNumber -> skip re-enqueue
          continue;
        }
      }

      const verification = this.verificationRepo.create({
        caregiverId: caregiver.id,
        certCode: cert.certCode,
        certNumber: cert.certNumber,
        normalizedCertNumber: cert.normalizedCertNumber,
        issuingAuthority: cert.issuingAuthority,
        sourcePortal: this.lookupProvider.name,
        status: CertVerificationStatus.CHECKING,
        expectedName: null,
        nameSource: null,
        matchedData: null,
        specialtyWarning: false,
        portalUrl: MEDINET_PORTAL_URL,
        errorMessage: null,
        checkedAt: null,
      });

      const saved = await this.verificationRepo.save(verification);

      const jobData: CertVerificationJobData = {
        verificationId: saved.id,
        caregiverId: caregiver.id,
        userId: caregiver.userId,
        certNumber: cert.certNumber,
        normalizedCertNumber: cert.normalizedCertNumber,
        issuingAuthority: cert.issuingAuthority,
        forceRefresh: Boolean(options.forceRefresh),
      };

      try {
        // Use verification UUID directly as jobId (no colons, guaranteed unique in BullMQ 5.x)
        await this.certQueue.add('verify-certificate', jobData, {
          jobId: saved.id,
          attempts: CERT_JOB_ATTEMPTS,
          backoff: {
            type: 'exponential',
            delay: CERT_JOB_BACKOFF_DELAY_MS,
          },
          removeOnComplete: true,
          removeOnFail: true,
        });

        results.push({
          verificationId: saved.id,
          jobId: saved.id,
          certNumber: cert.certNumber,
          status: CertVerificationStatus.CHECKING,
          reused: false,
        });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Không thể đẩy tác vụ kiểm tra vào hàng đợi';
        this.logger.error(`Failed to enqueue cert verification ${saved.id}: ${message}`);
        saved.status = CertVerificationStatus.UNABLE_TO_CHECK;
        saved.errorMessage = `Không thể xếp hàng kiểm tra tự động: ${message}`;
        saved.checkedAt = new Date();
        await this.verificationRepo.save(saved);

        results.push({
          verificationId: saved.id,
          jobId: saved.id,
          certNumber: cert.certNumber,
          status: CertVerificationStatus.UNABLE_TO_CHECK,
          reused: false,
        });
      }
    }

    return results;
  }

  async getLatestVerificationsForCaregiver(
    caregiverId: string,
  ): Promise<CertificateVerificationEntity[]> {
    const map = await this.getLatestMapForCaregiver(caregiverId);
    return Array.from(map.values());
  }

  async getLatestVerificationsForCaregivers(
    caregiverIds: string[],
  ): Promise<Map<string, CertificateVerificationEntity[]>> {
    const result = new Map<string, CertificateVerificationEntity[]>();
    if (caregiverIds.length === 0) {
      return result;
    }

    const rows = await this.verificationRepo.find({
      where: { caregiverId: In(caregiverIds) },
      order: { createdAt: 'DESC' },
    });

    const seenPerCaregiver = new Map<string, Set<string>>();
    for (const row of rows) {
      let seenCerts = seenPerCaregiver.get(row.caregiverId);
      if (!seenCerts) {
        seenCerts = new Set<string>();
        seenPerCaregiver.set(row.caregiverId, seenCerts);
      }
      if (seenCerts.has(row.normalizedCertNumber)) {
        continue;
      }
      seenCerts.add(row.normalizedCertNumber);

      const list = result.get(row.caregiverId) ?? [];
      list.push(row);
      result.set(row.caregiverId, list);
    }

    return result;
  }

  async expireStaleCheckingVerifications(now = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - CERT_CHECKING_STALE_MS);
    const updateResult = await this.verificationRepo.update(
      {
        status: CertVerificationStatus.CHECKING,
        createdAt: LessThan(cutoff),
      },
      {
        status: CertVerificationStatus.UNABLE_TO_CHECK,
        errorMessage: 'Quá thời gian xử lý (hết hạn kiểm tra sau 5 phút)',
        checkedAt: now,
      },
    );
    return updateResult.affected ?? 0;
  }

  async processVerificationJob(data: CertVerificationJobData): Promise<void> {
    const verification = await this.verificationRepo.findOne({
      where: { id: data.verificationId },
    });
    if (!verification) {
      return;
    }

    const caregiver = await this.caregiverRepo.findOne({
      where: { id: data.caregiverId },
    });
    if (!caregiver) {
      return;
    }

    const identity = await this.identityClient.resolveCaregiverName(data.userId);
    const cacheKey = this.buildCacheKey(data.normalizedCertNumber);

    let outcome: CertLookupOutcome | null = null;
    if (!data.forceRefresh) {
      const cached = await this.readCache(cacheKey);
      if (cached) {
        outcome =
          cached.kind === 'FOUND' && cached.data
            ? {
                kind: 'FOUND',
                sourcePortal: cached.sourcePortal,
                portalUrl: cached.portalUrl,
                data: cached.data,
              }
            : {
                kind: 'NOT_FOUND',
                sourcePortal: cached.sourcePortal,
                portalUrl: cached.portalUrl,
              };
      }
    }

    if (!outcome) {
      outcome = await this.lookupProvider.lookup(data.normalizedCertNumber, {
        issuingAuthority: data.issuingAuthority,
      });

      if (outcome.kind === 'FOUND') {
        await this.writeCache(
          cacheKey,
          {
            kind: 'FOUND',
            sourcePortal: outcome.sourcePortal,
            portalUrl: outcome.portalUrl,
            data: outcome.data,
          },
          CERT_CACHE_FOUND_TTL_SEC,
        );
      } else if (outcome.kind === 'NOT_FOUND') {
        // Short TTL (5 min) for NOT_FOUND so newly issued certs aren't stuck for 24h
        await this.writeCache(
          cacheKey,
          {
            kind: 'NOT_FOUND',
            sourcePortal: outcome.sourcePortal,
            portalUrl: outcome.portalUrl,
          },
          CERT_CACHE_NOT_FOUND_TTL_SEC,
        );
      }
    }

    verification.sourcePortal = outcome.sourcePortal;
    verification.portalUrl = outcome.portalUrl;
    verification.expectedName = identity.fullName;
    verification.nameSource = identity.nameSource;

    if (outcome.kind === 'TRANSIENT_ERROR') {
      // Throw so BullMQ retries with exponential backoff (5s -> 10s -> 20s)
      throw new TransientCertLookupError(outcome.reason, outcome.sourcePortal, outcome.portalUrl);
    }

    if (outcome.kind === 'CAPTCHA_OR_BLOCKED') {
      verification.status = CertVerificationStatus.UNABLE_TO_CHECK;
      verification.matchedData = null;
      verification.specialtyWarning = false;
      verification.errorMessage = outcome.reason;
      verification.checkedAt = new Date();
      await this.verificationRepo.save(verification);
      return;
    }

    if (outcome.kind === 'NOT_FOUND') {
      verification.status = CertVerificationStatus.NOT_FOUND;
      verification.matchedData = null;
      verification.specialtyWarning = false;
      verification.errorMessage = null;
      verification.checkedAt = new Date();
      await this.verificationRepo.save(verification);
      return;
    }

    // outcome.kind === 'FOUND'
    verification.matchedData = outcome.data;
    verification.specialtyWarning = hasSpecialtyWarning(
      caregiver.major,
      outcome.data.professionalTitle,
      outcome.data.practiceScope,
    );
    verification.checkedAt = new Date();

    if (!identity.fullName) {
      verification.status = CertVerificationStatus.UNABLE_TO_CHECK;
      verification.errorMessage =
        'Tìm thấy mã chứng chỉ trên cổng nhưng chưa có họ tên (eKYC/tài khoản) để đối chiếu';
    } else if (namesMatch(identity.fullName, outcome.data.fullName)) {
      verification.status = CertVerificationStatus.MATCH;
      verification.errorMessage = null;
    } else {
      verification.status = CertVerificationStatus.NAME_MISMATCH;
      verification.errorMessage = `Họ tên trên cổng (${outcome.data.fullName}) không khớp với hồ sơ (${identity.fullName})`;
    }

    await this.verificationRepo.save(verification);
  }

  async markFinalFailure(verificationId: string, errorMessage: string): Promise<void> {
    const verification = await this.verificationRepo.findOne({
      where: { id: verificationId },
    });
    if (!verification || verification.status !== CertVerificationStatus.CHECKING) {
      return;
    }

    verification.status = CertVerificationStatus.UNABLE_TO_CHECK;
    verification.errorMessage =
      errorMessage || 'Không thể tra cứu cổng thông tin sau nhiều lần thử';
    verification.checkedAt = new Date();
    await this.verificationRepo.save(verification);
  }

  async getPortalLiveDetail(
    caregiverId: string,
    verificationId: string,
  ): Promise<CertPortalLiveDetail | null> {
    const verification = await this.verificationRepo.findOne({
      where: { id: verificationId, caregiverId },
    });
    if (!verification) {
      return null;
    }

    if (
      verification.sourcePortal === 'HCMC_MEDINET' &&
      verification.matchedData?.detailId &&
      this.medinetProvider
    ) {
      const live = await this.medinetProvider.fetchDetail(verification.matchedData.detailId);
      if (live) {
        return {
          sourcePortal: live.sourcePortal,
          certNumber: verification.certNumber,
          searchPageUrl: live.searchPageUrl,
          directRecordUrl: null,
          fields: live.fields,
          workplaces: live.workplaces,
        };
      }
    }

    const md = verification.matchedData;
    const fields: Array<{ label: string; value: string }> = [];
    if (md?.fullName) fields.push({ label: 'Họ và tên', value: md.fullName });
    if (md?.certNumber) fields.push({ label: 'Số CCHN', value: md.certNumber });
    if (md?.issueDate) fields.push({ label: 'Ngày cấp', value: md.issueDate });
    if (md?.professionalTitle) fields.push({ label: 'Chức danh', value: md.professionalTitle });
    if (md?.practiceScope) fields.push({ label: 'Phạm vi chuyên môn', value: md.practiceScope });
    if (md?.issuingAuthority) fields.push({ label: 'Nơi cấp', value: md.issuingAuthority });
    if (md?.practiceStatus) fields.push({ label: 'Tình trạng', value: md.practiceStatus });

    const isHanoi = verification.sourcePortal === 'HANOI_SUCKHOETHUDO';
    return {
      sourcePortal: verification.sourcePortal || 'UNKNOWN',
      certNumber: verification.certNumber,
      searchPageUrl: isHanoi
        ? HANOI_PORTAL_URL
        : verification.portalUrl || MEDINET_SEARCH_PAGE_URL,
      directRecordUrl: isHanoi
        ? buildHanoiDirectRecordUrl(verification.normalizedCertNumber)
        : null,
      fields,
      workplaces: [],
    };
  }

  private async getLatestMapForCaregiver(
    caregiverId: string,
  ): Promise<Map<string, CertificateVerificationEntity>> {
    const rows = await this.verificationRepo.find({
      where: { caregiverId },
      order: { createdAt: 'DESC' },
    });

    const latestByCert = new Map<string, CertificateVerificationEntity>();
    for (const row of rows) {
      if (!latestByCert.has(row.normalizedCertNumber)) {
        latestByCert.set(row.normalizedCertNumber, row);
      }
    }
    return latestByCert;
  }

  private buildCacheKey(normalizedCertNumber: string): string {
    return `cert:lookup:${normalizedCertNumber}`;
  }

  private async readCache(key: string): Promise<CachedLookupPayload | null> {
    if (!this.redisCache) {
      return null;
    }
    try {
      const raw = await this.redisCache.get(key);
      if (!raw) {
        return null;
      }
      return JSON.parse(raw) as CachedLookupPayload;
    } catch {
      return null;
    }
  }

  private async writeCache(
    key: string,
    payload: CachedLookupPayload,
    ttlSec: number,
  ): Promise<void> {
    if (!this.redisCache) {
      return;
    }
    try {
      await this.redisCache.set(key, JSON.stringify(payload), 'EX', ttlSec);
    } catch {
      // Cache write failure should never fail verification
    }
  }
}
