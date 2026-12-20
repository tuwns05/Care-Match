import { CaregiverStatus, Specialty } from '@app/contracts';
import { Repository } from 'typeorm';
import { CertIdentityClient } from '../cert-verifier/cert-identity.client';
import { CertVerifierService } from '../cert-verifier/cert-verifier.service';
import { CaregiversService } from './caregivers.service';
import { CaregiverEntity } from './entities/caregiver.entity';

describe('CaregiversService 2-group CCHN rules', () => {
  let repo: jest.Mocked<Repository<CaregiverEntity>>;
  let certVerifier: jest.Mocked<CertVerifierService>;
  let service: CaregiversService;

  const baseDto = {
    department: 'Chăm sóc tại nhà',
    experienceYears: 3,
    skillsDescription: 'Chăm sóc người cao tuổi và mẹ bé',
    baseAddress: 'Q1, TP.HCM',
    baseLat: 10.7769,
    baseLon: 106.7009,
  };

  beforeEach(() => {
    repo = {
      findOne: jest.fn(),
      create: jest.fn((data) => ({ id: 'cg-1', ...data }) as CaregiverEntity),
      save: jest.fn(async (entity) => entity as CaregiverEntity),
    } as unknown as jest.Mocked<Repository<CaregiverEntity>>;

    certVerifier = {
      extractVerifiableCertificates: jest.fn((certs: Record<string, unknown>[] | null | undefined) =>
        (certs || [])
          .filter(
            (c: Record<string, unknown>) =>
              typeof c.certNumber === 'string' && c.certNumber.trim().length > 0,
          )
          .map((c: Record<string, unknown>) => ({
            certCode: String(c.certCode || ''),
            certNumber: String(c.certNumber).trim(),
            normalizedCertNumber: String(c.certNumber).trim().toUpperCase(),
            issuingAuthority: null,
          })),
      ),
      syncAndEnqueueForCaregiver: jest.fn().mockResolvedValue([]),
      getLatestVerificationsForCaregiver: jest.fn().mockResolvedValue([]),
    } as unknown as jest.Mocked<CertVerifierService>;

    service = new CaregiversService(repo, certVerifier);
  });

  it('allows CAREGIVER profile without certificates, clears certificates, skips verifier bot, and allows approval without reason', async () => {
    repo.findOne.mockResolvedValueOnce(null);

    const created = await service.createMyProfile('user-1', {
      ...baseDto,
      major: Specialty.CAREGIVER,
      certificates: [{ certCode: 'CERT_ELDERLY', certNumber: 'SHOULD-BE-DROPPED' }],
    });

    expect(created.certificates).toEqual([]);
    expect(certVerifier.syncAndEnqueueForCaregiver).not.toHaveBeenCalled();

    repo.findOne.mockResolvedValueOnce(created);
    const approved = await service.approveCaregiver(
      created.id,
      { status: CaregiverStatus.APPROVED },
      'admin-1',
    );
    expect(approved.status).toBe(CaregiverStatus.APPROVED);
  });

  it('rejects NURSE profile creation when no certificate number is provided', async () => {
    repo.findOne.mockResolvedValueOnce(null);

    await expect(
      service.createMyProfile('user-2', {
        ...baseDto,
        major: Specialty.NURSE,
        certificates: [],
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'CERTIFICATE_REQUIRED' }),
    });
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('rejects approving a NURSE profile that has no verifiable certificate', async () => {
    repo.findOne.mockResolvedValueOnce({
      id: 'cg-nurse',
      userId: 'user-2',
      major: Specialty.NURSE,
      certificates: [],
      status: CaregiverStatus.PENDING,
    } as unknown as CaregiverEntity);

    await expect(
      service.approveCaregiver('cg-nurse', { status: CaregiverStatus.APPROVED }, 'admin-1'),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'CERTIFICATE_REQUIRED' }),
    });
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('accepts NURSE profile with a certificate number and enqueues verification bot', async () => {
    repo.findOne.mockResolvedValueOnce(null);

    const created = await service.createMyProfile('user-3', {
      ...baseDto,
      major: Specialty.NURSE,
      certificates: [{ certCode: 'CERT_NURSING', certNumber: '004115/HNO-CCHN' }],
    });

    expect(created.certificates).toHaveLength(1);
    expect(certVerifier.syncAndEnqueueForCaregiver).toHaveBeenCalledWith(created, {
      onlyMissingOrChanged: true,
    });
  });

  it('auto-approves CAREGIVER profile when eKYC is verified, while keeping NURSE pending', async () => {
    const identityClient = {
      isEkycVerified: jest.fn().mockResolvedValue(true),
    } as unknown as CertIdentityClient;
    const serviceWithIdentity = new CaregiversService(repo, certVerifier, undefined, identityClient);

    repo.findOne.mockResolvedValueOnce(null);
    const regular = await serviceWithIdentity.createMyProfile('user-regular', {
      ...baseDto,
      major: Specialty.CAREGIVER,
      certificates: [],
    });
    expect(regular.status).toBe(CaregiverStatus.APPROVED);

    repo.findOne.mockResolvedValueOnce(null);
    const nurse = await serviceWithIdentity.createMyProfile('user-nurse', {
      ...baseDto,
      major: Specialty.NURSE,
      certificates: [{ certCode: 'CERT_NURSING', certNumber: '004115/HNO-CCHN' }],
    });
    expect(nurse.status).toBe(CaregiverStatus.PENDING);
  });
});
