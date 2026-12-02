import { Repository } from 'typeorm';
import { AppException } from '@app/common';
import { CaregiverStatus, CertVerificationStatus, Specialty } from '@app/contracts';
import { CertVerifierService } from '../cert-verifier/cert-verifier.service';
import { CaregiversService } from './caregivers.service';
import { CaregiverEntity } from './entities/caregiver.entity';
import { CertificateVerificationEntity } from './entities/certificate-verification.entity';

describe('CaregiversService - approval audit rules', () => {
  let caregiverRepo: jest.Mocked<Repository<CaregiverEntity>>;
  let certVerifierService: jest.Mocked<CertVerifierService>;
  let service: CaregiversService;

  const baseCaregiver = (): CaregiverEntity => ({
    id: 'cg-1',
    userId: 'user-1',
    major: Specialty.DOCTOR,
    department: 'Nội khoa',
    experienceYears: 4,
    skillsDescription: 'Khám nội',
    certificates: [{ certCode: 'CERT_DOC', certNumber: '000001/HCM-CCHN' }],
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
  });

  beforeEach(() => {
    caregiverRepo = {
      findOne: jest.fn(async () => baseCaregiver()),
      save: jest.fn(async (entity) => entity as CaregiverEntity),
    } as any;

    certVerifierService = {
      extractVerifiableCertificates: jest.fn(() => [
        {
          certCode: 'CERT_DOC',
          certNumber: '000001/HCM-CCHN',
          normalizedCertNumber: '000001/HCM-CCHN',
          issuingAuthority: null,
        },
      ]),
      getLatestVerificationsForCaregiver: jest.fn(),
      syncAndEnqueueForCaregiver: jest.fn(async () => []),
      getLatestVerificationsForCaregivers: jest.fn(async () => new Map()),
    } as any;

    service = new CaregiversService(caregiverRepo, certVerifierService);
  });

  it.each([
    ['no verification (legacy profile)', []],
    [
      'CHECKING',
      [
        {
          id: 'v1',
          normalizedCertNumber: '000001/HCM-CCHN',
          status: CertVerificationStatus.CHECKING,
        } as CertificateVerificationEntity,
      ],
    ],
    [
      'NOT_FOUND',
      [
        {
          id: 'v2',
          normalizedCertNumber: '000001/HCM-CCHN',
          status: CertVerificationStatus.NOT_FOUND,
        } as CertificateVerificationEntity,
      ],
    ],
    [
      'NAME_MISMATCH',
      [
        {
          id: 'v3',
          normalizedCertNumber: '000001/HCM-CCHN',
          status: CertVerificationStatus.NAME_MISMATCH,
        } as CertificateVerificationEntity,
      ],
    ],
    [
      'UNABLE_TO_CHECK',
      [
        {
          id: 'v4',
          normalizedCertNumber: '000001/HCM-CCHN',
          status: CertVerificationStatus.UNABLE_TO_CHECK,
        } as CertificateVerificationEntity,
      ],
    ],
  ])('rejects APPROVED without reason when cert status is %s', async (_label, verifications) => {
    certVerifierService.getLatestVerificationsForCaregiver.mockResolvedValue(verifications);

    await expect(
      service.approveCaregiver('cg-1', { status: CaregiverStatus.APPROVED }, 'admin-1'),
    ).rejects.toThrow(AppException);
  });

  it('allows APPROVED with reason when cert !== MATCH and records approvedBy + snapshot', async () => {
    const verifications = [
      {
        id: 'v-manual',
        certCode: 'CERT_DOC',
        certNumber: '000001/HCM-CCHN',
        normalizedCertNumber: '000001/HCM-CCHN',
        sourcePortal: 'HCMC_MEDINET',
        status: CertVerificationStatus.UNABLE_TO_CHECK,
        expectedName: 'Nguyễn Văn A',
        nameSource: null,
        matchedData: null,
        specialtyWarning: false,
        errorMessage: 'CAPTCHA',
        checkedAt: new Date('2026-12-01T00:00:00.000Z'),
      } as CertificateVerificationEntity,
    ];
    certVerifierService.getLatestVerificationsForCaregiver.mockResolvedValue(verifications);

    const updated = await service.approveCaregiver(
      'cg-1',
      { status: CaregiverStatus.APPROVED, reason: 'Admin đã tra tay xác nhận hợp lệ' },
      'admin-99',
    );

    expect(updated.status).toBe(CaregiverStatus.APPROVED);
    expect(updated.approvedBy).toBe('admin-99');
    expect(updated.approvalReason).toBe('Admin đã tra tay xác nhận hợp lệ');
    expect(updated.verificationSnapshot).toHaveLength(1);
    expect(updated.verificationSnapshot?.[0]).toMatchObject({
      verificationId: 'v-manual',
      status: CertVerificationStatus.UNABLE_TO_CHECK,
    });
  });

  it('allows APPROVED without reason when all verifiable certs are MATCH', async () => {
    certVerifierService.getLatestVerificationsForCaregiver.mockResolvedValue([
      {
        id: 'v-ok',
        certCode: 'CERT_DOC',
        certNumber: '000001/HCM-CCHN',
        normalizedCertNumber: '000001/HCM-CCHN',
        sourcePortal: 'HCMC_MEDINET',
        status: CertVerificationStatus.MATCH,
        expectedName: 'Phạm Thị Bình Minh',
        nameSource: null,
        matchedData: null,
        specialtyWarning: false,
        errorMessage: null,
        checkedAt: new Date(),
      } as CertificateVerificationEntity,
    ]);

    const updated = await service.approveCaregiver(
      'cg-1',
      { status: CaregiverStatus.APPROVED },
      'admin-99',
    );

    expect(updated.status).toBe(CaregiverStatus.APPROVED);
    expect(updated.approvedBy).toBe('admin-99');
  });
});
