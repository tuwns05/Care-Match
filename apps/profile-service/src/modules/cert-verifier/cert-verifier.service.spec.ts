import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { Repository } from 'typeorm';
import {
  CaregiverStatus,
  CertNameSource,
  CertVerificationStatus,
  Specialty,
} from '@app/contracts';
import { CaregiverEntity } from '../caregivers/entities/caregiver.entity';
import { CertificateVerificationEntity } from '../caregivers/entities/certificate-verification.entity';
import { CertIdentityClient } from './cert-identity.client';
import {
  CERT_CACHE_FOUND_TTL_SEC,
  CERT_CACHE_NOT_FOUND_TTL_SEC,
  CERT_CHECKING_STALE_MS,
  CERT_JOB_ATTEMPTS,
  CERT_JOB_BACKOFF_DELAY_MS,
} from './cert-verifier.constants';
import { CertVerifierService, TransientCertLookupError } from './cert-verifier.service';
import { CertLookupProvider } from './providers/cert-lookup-provider.interface';

function createCaregiver(overrides: Partial<CaregiverEntity> = {}): CaregiverEntity {
  return {
    id: 'cg-1',
    userId: 'user-1',
    major: Specialty.DOCTOR,
    department: 'Nhi khoa',
    experienceYears: 5,
    skillsDescription: 'Khám nhi',
    certificates: [{ certCode: 'CERT_DOCTOR', certNumber: '000001/HCM-CCHN' }],
    baseAddress: 'TP.HCM',
    baseLat: 10.77,
    baseLon: 106.7,
    ratingAvg: 0,
    ratingCount: 0,
    status: CaregiverStatus.PENDING,
    approvalReason: null,
    approvedBy: null,
    verificationSnapshot: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe('CertVerifierService', () => {
  let verificationRepo: jest.Mocked<Repository<CertificateVerificationEntity>>;
  let caregiverRepo: jest.Mocked<Repository<CaregiverEntity>>;
  let certQueue: jest.Mocked<Queue>;
  let lookupProvider: jest.Mocked<CertLookupProvider>;
  let identityClient: jest.Mocked<CertIdentityClient>;
  let redisCache: {
    get: jest.Mock;
    set: jest.Mock;
    disconnect: jest.Mock;
  };
  let service: CertVerifierService;

  beforeEach(() => {
    verificationRepo = {
      find: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn((v) => ({ id: 'verif-uuid-1', createdAt: new Date(), ...v }) as any),
      save: jest.fn(async (v) => v as any),
      delete: jest.fn(async () => ({ affected: 0 }) as any),
      update: jest.fn(async () => ({ affected: 1 }) as any),
    } as any;

    caregiverRepo = {
      findOne: jest.fn(),
    } as any;

    certQueue = {
      add: jest.fn(async () => ({ id: 'verif-uuid-1' }) as any),
    } as any;

    lookupProvider = {
      name: 'HCMC_MEDINET',
      lookup: jest.fn(),
    };

    identityClient = {
      resolveCaregiverName: jest.fn(),
    } as any;

    redisCache = {
      get: jest.fn(async () => null),
      set: jest.fn(async () => 'OK' as any),
      disconnect: jest.fn(),
    };

    service = new CertVerifierService(
      verificationRepo,
      caregiverRepo,
      certQueue,
      lookupProvider,
      identityClient,
      redisCache as unknown as Redis,
    );
  });

  it('enqueues with jobId = verificationId (no colons) and exponential backoff 5s/10s/20s', async () => {
    verificationRepo.find.mockResolvedValue([]);
    const caregiver = createCaregiver();

    const jobs = await service.syncAndEnqueueForCaregiver(caregiver);

    expect(jobs).toHaveLength(1);
    expect(jobs[0].jobId).toBe('verif-uuid-1');
    expect(jobs[0].jobId.includes(':')).toBe(false);
    expect(certQueue.add).toHaveBeenCalledWith(
      'verify-certificate',
      expect.objectContaining({
        verificationId: 'verif-uuid-1',
        normalizedCertNumber: '000001/HCM-CCHN',
      }),
      expect.objectContaining({
        jobId: 'verif-uuid-1',
        attempts: CERT_JOB_ATTEMPTS,
        backoff: { type: 'exponential', delay: CERT_JOB_BACKOFF_DELAY_MS },
        removeOnComplete: true,
        removeOnFail: true,
      }),
    );
  });

  it('reuses active CHECKING job under 5 minutes to prevent duplicate spam', async () => {
    verificationRepo.find.mockResolvedValue([
      {
        id: 'existing-checking-id',
        caregiverId: 'cg-1',
        normalizedCertNumber: '000001/HCM-CCHN',
        status: CertVerificationStatus.CHECKING,
        createdAt: new Date(Date.now() - 60_000),
      } as CertificateVerificationEntity,
    ]);

    const jobs = await service.syncAndEnqueueForCaregiver(createCaregiver(), {
      forceRefresh: true,
    });

    expect(jobs).toEqual([
      expect.objectContaining({
        verificationId: 'existing-checking-id',
        jobId: 'existing-checking-id',
        status: CertVerificationStatus.CHECKING,
        reused: true,
      }),
    ]);
    expect(certQueue.add).not.toHaveBeenCalled();
  });

  it('expires stale CHECKING job (> 5 minutes) and enqueues a fresh verification', async () => {
    const staleRow = {
      id: 'stale-checking-id',
      caregiverId: 'cg-1',
      normalizedCertNumber: '000001/HCM-CCHN',
      status: CertVerificationStatus.CHECKING,
      createdAt: new Date(Date.now() - CERT_CHECKING_STALE_MS - 10_000),
    } as CertificateVerificationEntity;

    verificationRepo.find.mockResolvedValue([staleRow]);
    verificationRepo.create.mockImplementation(
      (v) => ({ id: 'fresh-verif-id', createdAt: new Date(), ...v }) as any,
    );

    const jobs = await service.syncAndEnqueueForCaregiver(createCaregiver(), {
      forceRefresh: true,
    });

    expect(staleRow.status).toBe(CertVerificationStatus.UNABLE_TO_CHECK);
    expect(jobs[0]).toEqual(
      expect.objectContaining({
        verificationId: 'fresh-verif-id',
        jobId: 'fresh-verif-id',
        reused: false,
      }),
    );
    expect(certQueue.add).toHaveBeenCalledTimes(1);
  });

  it('marks verification UNABLE_TO_CHECK immediately if queue.add throws', async () => {
    verificationRepo.find.mockResolvedValue([]);
    certQueue.add.mockRejectedValue(new Error('Redis connection refused'));

    const jobs = await service.syncAndEnqueueForCaregiver(createCaregiver());

    expect(jobs[0].status).toBe(CertVerificationStatus.UNABLE_TO_CHECK);
    expect(verificationRepo.save).toHaveBeenLastCalledWith(
      expect.objectContaining({
        status: CertVerificationStatus.UNABLE_TO_CHECK,
      }),
    );
  });

  it('marks MATCH and caches for 24h when portal cert and eKYC name match', async () => {
    const verif = {
      id: 'verif-1',
      caregiverId: 'cg-1',
      normalizedCertNumber: '000001/HCM-CCHN',
      status: CertVerificationStatus.CHECKING,
    } as CertificateVerificationEntity;

    verificationRepo.findOne.mockResolvedValue(verif);
    caregiverRepo.findOne.mockResolvedValue(createCaregiver());
    identityClient.resolveCaregiverName.mockResolvedValue({
      fullName: 'Phạm Thị Bình Minh',
      nameSource: CertNameSource.EKYC,
    });
    lookupProvider.lookup.mockResolvedValue({
      kind: 'FOUND',
      sourcePortal: 'HCMC_MEDINET',
      portalUrl: 'https://tracuu.medinet.org.vn/',
      data: {
        fullName: 'PHẠM THỊ BÌNH MINH',
        certNumber: '000001/HCM-CCHN',
        issueDate: '27/03/2012',
        professionalTitle: 'Bác sĩ',
        practiceScope: 'Khám bệnh, chữa bệnh chuyên khoa Nhi.',
        issuingAuthority: 'Sở Y tế TP. Hồ Chí Minh',
        practiceStatus: 'Hoạt động',
      },
    });

    await service.processVerificationJob({
      verificationId: 'verif-1',
      caregiverId: 'cg-1',
      userId: 'user-1',
      certNumber: '000001/HCM-CCHN',
      normalizedCertNumber: '000001/HCM-CCHN',
    });

    expect(verif.status).toBe(CertVerificationStatus.MATCH);
    expect(verif.nameSource).toBe(CertNameSource.EKYC);
    expect(verif.specialtyWarning).toBe(false);
    expect(redisCache.set).toHaveBeenCalledWith(
      'cert:lookup:000001/HCM-CCHN',
      expect.any(String),
      'EX',
      CERT_CACHE_FOUND_TTL_SEC,
    );
  });

  it('marks NAME_MISMATCH when someone submits another doctor certificate number', async () => {
    const verif = {
      id: 'verif-2',
      caregiverId: 'cg-1',
      normalizedCertNumber: '000001/HCM-CCHN',
      status: CertVerificationStatus.CHECKING,
    } as CertificateVerificationEntity;

    verificationRepo.findOne.mockResolvedValue(verif);
    caregiverRepo.findOne.mockResolvedValue(createCaregiver());
    identityClient.resolveCaregiverName.mockResolvedValue({
      fullName: 'Nguyễn Văn Gian Lận',
      nameSource: CertNameSource.EKYC,
    });
    lookupProvider.lookup.mockResolvedValue({
      kind: 'FOUND',
      sourcePortal: 'HCMC_MEDINET',
      portalUrl: 'https://tracuu.medinet.org.vn/',
      data: {
        fullName: 'PHẠM THỊ BÌNH MINH',
        certNumber: '000001/HCM-CCHN',
        issueDate: '27/03/2012',
        professionalTitle: 'Bác sĩ',
        practiceScope: 'Nhi',
        issuingAuthority: 'Sở Y tế TP. Hồ Chí Minh',
        practiceStatus: 'Hoạt động',
      },
    });

    await service.processVerificationJob({
      verificationId: 'verif-2',
      caregiverId: 'cg-1',
      userId: 'user-1',
      certNumber: '000001/HCM-CCHN',
      normalizedCertNumber: '000001/HCM-CCHN',
    });

    expect(verif.status).toBe(CertVerificationStatus.NAME_MISMATCH);
  });

  it('marks NOT_FOUND and caches only for 5 minutes (not 24h)', async () => {
    const verif = {
      id: 'verif-3',
      caregiverId: 'cg-1',
      normalizedCertNumber: '999999/HCM-CCHN',
      status: CertVerificationStatus.CHECKING,
    } as CertificateVerificationEntity;

    verificationRepo.findOne.mockResolvedValue(verif);
    caregiverRepo.findOne.mockResolvedValue(createCaregiver());
    identityClient.resolveCaregiverName.mockResolvedValue({
      fullName: 'Nguyễn Văn A',
      nameSource: CertNameSource.AUTH,
    });
    lookupProvider.lookup.mockResolvedValue({
      kind: 'NOT_FOUND',
      sourcePortal: 'HCMC_MEDINET',
      portalUrl: 'https://tracuu.medinet.org.vn/',
    });

    await service.processVerificationJob({
      verificationId: 'verif-3',
      caregiverId: 'cg-1',
      userId: 'user-1',
      certNumber: '999999/HCM-CCHN',
      normalizedCertNumber: '999999/HCM-CCHN',
    });

    expect(verif.status).toBe(CertVerificationStatus.NOT_FOUND);
    expect(redisCache.set).toHaveBeenCalledWith(
      'cert:lookup:999999/HCM-CCHN',
      expect.any(String),
      'EX',
      CERT_CACHE_NOT_FOUND_TTL_SEC,
    );
  });

  it('marks UNABLE_TO_CHECK without throwing when portal requires CAPTCHA', async () => {
    const verif = {
      id: 'verif-4',
      caregiverId: 'cg-1',
      normalizedCertNumber: '000001/HCM-CCHN',
      status: CertVerificationStatus.CHECKING,
    } as CertificateVerificationEntity;

    verificationRepo.findOne.mockResolvedValue(verif);
    caregiverRepo.findOne.mockResolvedValue(createCaregiver());
    identityClient.resolveCaregiverName.mockResolvedValue({
      fullName: 'Phạm Thị Bình Minh',
      nameSource: CertNameSource.EKYC,
    });
    lookupProvider.lookup.mockResolvedValue({
      kind: 'CAPTCHA_OR_BLOCKED',
      sourcePortal: 'HCMC_MEDINET',
      portalUrl: 'https://tracuu.medinet.org.vn/',
      reason: 'Yêu cầu CAPTCHA',
    });

    await service.processVerificationJob({
      verificationId: 'verif-4',
      caregiverId: 'cg-1',
      userId: 'user-1',
      certNumber: '000001/HCM-CCHN',
      normalizedCertNumber: '000001/HCM-CCHN',
    });

    expect(verif.status).toBe(CertVerificationStatus.UNABLE_TO_CHECK);
    expect(verif.errorMessage).toContain('CAPTCHA');
  });

  it('throws TransientCertLookupError on transient errors so BullMQ retries', async () => {
    const verif = {
      id: 'verif-5',
      caregiverId: 'cg-1',
      normalizedCertNumber: '000001/HCM-CCHN',
      status: CertVerificationStatus.CHECKING,
    } as CertificateVerificationEntity;

    verificationRepo.findOne.mockResolvedValue(verif);
    caregiverRepo.findOne.mockResolvedValue(createCaregiver());
    identityClient.resolveCaregiverName.mockResolvedValue({
      fullName: 'Phạm Thị Bình Minh',
      nameSource: CertNameSource.EKYC,
    });
    lookupProvider.lookup.mockResolvedValue({
      kind: 'TRANSIENT_ERROR',
      sourcePortal: 'HCMC_MEDINET',
      portalUrl: 'https://tracuu.medinet.org.vn/',
      reason: 'HTTP 503',
    });

    await expect(
      service.processVerificationJob({
        verificationId: 'verif-5',
        caregiverId: 'cg-1',
        userId: 'user-1',
        certNumber: '000001/HCM-CCHN',
        normalizedCertNumber: '000001/HCM-CCHN',
      }),
    ).rejects.toThrow(TransientCertLookupError);
  });

  it('transitions CHECKING to UNABLE_TO_CHECK on markFinalFailure', async () => {
    const verif = {
      id: 'verif-6',
      status: CertVerificationStatus.CHECKING,
    } as CertificateVerificationEntity;
    verificationRepo.findOne.mockResolvedValue(verif);

    await service.markFinalFailure('verif-6', 'Timeout after 3 attempts');

    expect(verif.status).toBe(CertVerificationStatus.UNABLE_TO_CHECK);
    expect(verif.errorMessage).toBe('Timeout after 3 attempts');
  });
});
