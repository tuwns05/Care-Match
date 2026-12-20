import { HttpStatus, Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, MoreThanOrEqual, Repository } from 'typeorm';
import { AppException, createPaginatedResult } from '@app/common';
import {
  CaregiverStatus,
  CertVerificationStatus,
  JwtUserPayload,
  Role,
  Specialty,
} from '@app/contracts';
import { CertIdentityClient } from '../cert-verifier/cert-identity.client';
import { CertOcrService } from '../cert-verifier/cert-ocr.service';
import { CertVerifierService } from '../cert-verifier/cert-verifier.service';
import {
  ApproveCaregiverDto,
  CaregiverIndexFeedQueryDto,
  CreateCaregiverProfileDto,
  ListCaregiversQueryDto,
  UpdateCaregiverProfileDto,
} from './dto/caregivers.dto';
import { CaregiverEntity } from './entities/caregiver.entity';
import { CertificateVerificationEntity } from './entities/certificate-verification.entity';

export type CaregiverWithVerifications = CaregiverEntity & {
  certificateVerifications?: CertificateVerificationEntity[];
};

function isMedicalSpecialty(major: Specialty): boolean {
  return major !== Specialty.CAREGIVER;
}

@Injectable()
export class CaregiversService {
  constructor(
    @InjectRepository(CaregiverEntity)
    private readonly caregiverRepo: Repository<CaregiverEntity>,
    private readonly certVerifierService: CertVerifierService,
    @Optional()
    private readonly certOcrService?: CertOcrService,
    @Optional()
    private readonly certIdentityClient?: CertIdentityClient,
  ) {}

  async ocrCertificate(imageDataUrl: string) {
    if (!this.certOcrService) {
      throw new AppException(
        HttpStatus.SERVICE_UNAVAILABLE,
        'CERT_OCR_UNAVAILABLE',
        'Dịch vụ quét ảnh chứng chỉ chưa sẵn sàng',
      );
    }
    return this.certOcrService.extractFromImageDataUrl(imageDataUrl);
  }

  async createMyProfile(userId: string, dto: CreateCaregiverProfileDto) {
    const existing = await this.caregiverRepo.findOne({ where: { userId } });
    if (existing) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'CAREGIVER_PROFILE_EXISTS',
        'Tài khoản này đã có hồ sơ nhân viên chăm sóc',
      );
    }

    const isMedical = isMedicalSpecialty(dto.major);
    const rawCerts = (dto.certificates || []) as unknown as Record<string, unknown>[];
    if (
      isMedical &&
      this.certVerifierService.extractVerifiableCertificates(rawCerts).length === 0
    ) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'CERTIFICATE_REQUIRED',
        'Nhân viên y tế bắt buộc khai báo ít nhất 1 chứng chỉ hành nghề (CCHN)',
      );
    }

    const autoApproveRegular =
      !isMedical && Boolean(await this.certIdentityClient?.isEkycVerified(userId));

    const caregiver = this.caregiverRepo.create({
      userId,
      major: dto.major,
      department: dto.department.trim(),
      experienceYears: dto.experienceYears,
      skillsDescription: dto.skillsDescription.trim(),
      certificates: isMedical ? rawCerts : [],
      baseAddress: dto.baseAddress.trim(),
      baseLat: dto.baseLat,
      baseLon: dto.baseLon,
      status: autoApproveRegular ? CaregiverStatus.APPROVED : CaregiverStatus.PENDING,
    });
    const saved = await this.caregiverRepo.save(caregiver);

    if (isMedical) {
      await this.certVerifierService.syncAndEnqueueForCaregiver(saved, {
        onlyMissingOrChanged: true,
      });
    }

    return saved;
  }

  async getMyProfile(userId: string) {
    const caregiver = await this.caregiverRepo.findOne({ where: { userId } });
    if (!caregiver) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'CAREGIVER_PROFILE_NOT_FOUND',
        'Bạn chưa tạo hồ sơ nhân viên chăm sóc',
      );
    }
    return caregiver;
  }

  async updateMyProfile(userId: string, dto: UpdateCaregiverProfileDto) {
    const caregiver = await this.getMyProfile(userId);

    if (dto.major !== undefined) caregiver.major = dto.major;
    if (dto.department !== undefined) caregiver.department = dto.department.trim();
    if (dto.experienceYears !== undefined) caregiver.experienceYears = dto.experienceYears;
    if (dto.skillsDescription !== undefined) {
      caregiver.skillsDescription = dto.skillsDescription.trim();
    }
    if (dto.certificates !== undefined) {
      caregiver.certificates = dto.certificates as unknown as Record<string, unknown>[];
    }
    if (dto.baseAddress !== undefined) caregiver.baseAddress = dto.baseAddress.trim();
    if (dto.baseLat !== undefined) caregiver.baseLat = dto.baseLat;
    if (dto.baseLon !== undefined) caregiver.baseLon = dto.baseLon;

    const isMedical = isMedicalSpecialty(caregiver.major);
    if (!isMedical) {
      caregiver.certificates = [];
      if (
        caregiver.status === CaregiverStatus.PENDING &&
        Boolean(await this.certIdentityClient?.isEkycVerified(userId))
      ) {
        caregiver.status = CaregiverStatus.APPROVED;
      }
    } else if (
      this.certVerifierService.extractVerifiableCertificates(caregiver.certificates).length === 0
    ) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'CERTIFICATE_REQUIRED',
        'Nhân viên y tế bắt buộc khai báo ít nhất 1 chứng chỉ hành nghề (CCHN)',
      );
    }

    const saved = await this.caregiverRepo.save(caregiver);

    if (isMedical && (dto.certificates !== undefined || dto.major !== undefined)) {
      await this.certVerifierService.syncAndEnqueueForCaregiver(saved, {
        onlyMissingOrChanged: true,
      });
    }

    return saved;
  }

  async listCaregivers(query: ListCaregiversQueryDto, currentUser?: JwtUserPayload) {
    const where: FindOptionsWhere<CaregiverEntity> = {};
    if (query.specialty) {
      where.major = query.specialty;
    }

    const isAdmin = currentUser?.role === Role.ADMIN;
    if (isAdmin) {
      if (query.status) {
        where.status = query.status;
      }
    } else {
      where.status = CaregiverStatus.APPROVED;
    }

    const page = query.page || 1;
    const limit = query.limit || 20;
    const [items, total] = await this.caregiverRepo.findAndCount({
      where,
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    if (!isAdmin) {
      return createPaginatedResult(items, total, page, limit);
    }

    const verificationsMap = await this.certVerifierService.getLatestVerificationsForCaregivers(
      items.map((item) => item.id),
    );
    const enriched: CaregiverWithVerifications[] = items.map((item) => ({
      ...item,
      certificateVerifications: verificationsMap.get(item.id) ?? [],
    }));
    return createPaginatedResult(enriched, total, page, limit);
  }

  async getCaregiverById(
    id: string,
    currentUser?: JwtUserPayload,
  ): Promise<CaregiverWithVerifications> {
    const caregiver = await this.findCaregiverEntityOrFail(id);
    if (currentUser?.role === Role.ADMIN) {
      const verifications = await this.certVerifierService.getLatestVerificationsForCaregiver(
        caregiver.id,
      );
      return {
        ...caregiver,
        certificateVerifications: verifications,
      };
    }
    return caregiver;
  }

  async verifyCaregiverCertificates(id: string) {
    const caregiver = await this.findCaregiverEntityOrFail(id);
    const jobs = await this.certVerifierService.syncAndEnqueueForCaregiver(caregiver, {
      forceRefresh: true,
    });

    const hasChecking = jobs.some((job) => job.status === CertVerificationStatus.CHECKING);
    return {
      caregiverId: caregiver.id,
      status: hasChecking
        ? CertVerificationStatus.CHECKING
        : (jobs[0]?.status ?? null),
      jobIds: jobs.map((job) => job.jobId),
      jobs,
    };
  }

  async getCaregiverCertificateVerifications(id: string) {
    const caregiver = await this.findCaregiverEntityOrFail(id);
    const items = await this.certVerifierService.getLatestVerificationsForCaregiver(caregiver.id);
    return {
      caregiverId: caregiver.id,
      items,
    };
  }

  async getCertificatePortalDetail(caregiverId: string, verificationId: string) {
    await this.findCaregiverEntityOrFail(caregiverId);
    const detail = await this.certVerifierService.getPortalLiveDetail(caregiverId, verificationId);
    if (!detail) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'CERT_VERIFICATION_NOT_FOUND',
        'Không tìm thấy bản ghi xác minh chứng chỉ',
      );
    }
    return detail;
  }

  async approveCaregiver(
    id: string,
    dto: ApproveCaregiverDto,
    adminUserId: string,
  ): Promise<CaregiverWithVerifications> {
    const caregiver = await this.findCaregiverEntityOrFail(id);
    const verifications = await this.certVerifierService.getLatestVerificationsForCaregiver(
      caregiver.id,
    );

    if (dto.status === CaregiverStatus.APPROVED && isMedicalSpecialty(caregiver.major)) {
      const verifiableCerts = this.certVerifierService.extractVerifiableCertificates(
        caregiver.certificates,
      );
      if (verifiableCerts.length === 0) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'CERTIFICATE_REQUIRED',
          'Không thể duyệt hồ sơ nhân viên y tế khi chưa có chứng chỉ hành nghề (CCHN)',
        );
      }

      const verificationByCert = new Map(
        verifications.map((v) => [v.normalizedCertNumber, v]),
      );

      const hasUnmatchedCert = verifiableCerts.some((cert) => {
        const latest = verificationByCert.get(cert.normalizedCertNumber);
        return !latest || latest.status !== CertVerificationStatus.MATCH;
      });

      const trimmedReason = dto.reason?.trim() || '';
      if (hasUnmatchedCert && !trimmedReason) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'APPROVAL_REASON_REQUIRED',
          'Bắt buộc nhập lý do duyệt khi hồ sơ có chứng chỉ hành nghề chưa ở trạng thái MATCH',
        );
      }
    }

    caregiver.status = dto.status;
    caregiver.approvalReason = dto.reason?.trim() || null;
    caregiver.approvedBy = adminUserId;
    caregiver.verificationSnapshot = verifications.map((v) => ({
      verificationId: v.id,
      certCode: v.certCode,
      certNumber: v.certNumber,
      sourcePortal: v.sourcePortal,
      status: v.status,
      expectedName: v.expectedName,
      nameSource: v.nameSource,
      matchedData: v.matchedData,
      specialtyWarning: v.specialtyWarning,
      errorMessage: v.errorMessage,
      checkedAt: v.checkedAt ? v.checkedAt.toISOString() : null,
    }));

    const saved = await this.caregiverRepo.save(caregiver);
    return {
      ...saved,
      certificateVerifications: verifications,
    };
  }

  async getIndexFeed(query: CaregiverIndexFeedQueryDto) {
    const where: FindOptionsWhere<CaregiverEntity> = {
      status: CaregiverStatus.APPROVED,
    };
    if (query.updatedSince) {
      const since = new Date(query.updatedSince);
      if (!Number.isNaN(since.getTime())) {
        where.updatedAt = MoreThanOrEqual(since);
      }
    }

    const items = await this.caregiverRepo.find({
      where,
      order: { updatedAt: 'ASC' },
    });
    return { items, count: items.length };
  }

  private async findCaregiverEntityOrFail(id: string): Promise<CaregiverEntity> {
    const caregiver = await this.caregiverRepo.findOne({ where: { id } });
    if (!caregiver) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'CAREGIVER_NOT_FOUND',
        'Không tìm thấy hồ sơ nhân viên chăm sóc',
      );
    }
    return caregiver;
  }
}
