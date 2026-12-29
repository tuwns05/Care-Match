import { LivenessService } from './liveness.service';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppException } from '@app/common';
import { EkycStatus } from '@app/contracts';
import {
  AdminEkycDecisionDto,
  AdminListEkycQueryDto,
  OcrCccdDto,
  SubmitEkycDto,
} from './dto/ekyc.dto';
import { EkycVerificationEntity } from './entities/ekyc-verification.entity';
import { CccdOcrResult, CccdOcrService } from './providers/cccd-ocr.service';
import { EKYC_PROVIDER_TOKEN, EkycProvider } from './providers/ekyc-provider.interface';
import { FaceMatchService } from './providers/face-match.service';

export interface EkycVerificationView {
  id: string | null;
  userId: string;
  idNumber: string | null;
  fullName: string | null;
  dateOfBirth: string | null;
  address: string | null;
  issueDate: string | null;
  issuePlace: string | null;
  livenessChallenges: string[];
  provider: string | null;
  livenessScore: number | null;
  faceMatchScore: number | null;
  status: EkycStatus | 'UNVERIFIED';
  failureReason: string | null;
  reviewReason: string | null;
  verifiedAt: Date | null;
  updatedAt: Date | null;
}

export interface AdminEkycVerificationView extends EkycVerificationView {
  frontImage: string;
  backImage: string;
  selfieImage: string;
  ocrSnapshot: Record<string, unknown> | null;
}

@Injectable()
export class EkycService {
  constructor(
    @InjectRepository(EkycVerificationEntity)
    private readonly ekycRepo: Repository<EkycVerificationEntity>,
    @Inject(EKYC_PROVIDER_TOKEN)
    private readonly ekycProvider: EkycProvider,
    private readonly cccdOcrService: CccdOcrService,
    private readonly faceMatchService: FaceMatchService,
    private liveness: LivenessService,
  ) {}

  async extractOcr(dto: OcrCccdDto): Promise<CccdOcrResult> {
    return this.cccdOcrService.extract(dto.frontImage, dto.backImage);
  }

  async getMyVerification(userId: string): Promise<EkycVerificationView> {
    const existing = await this.ekycRepo.findOne({ where: { userId } });
    if (!existing) {
      return {
        id: null,
        userId,
        idNumber: null,
        fullName: null,
        dateOfBirth: null,
        address: null,
        issueDate: null,
        issuePlace: null,
        livenessChallenges: [],
        provider: null,
        livenessScore: null,
        faceMatchScore: null,
        status: 'UNVERIFIED',
        failureReason: null,
        reviewReason: null,
        verifiedAt: null,
        updatedAt: null,
      };
    }

    return this.toView(existing);
  }

  async verifyForCaregiver(userId: string, dto: SubmitEkycDto): Promise<EkycVerificationView> {
    const trimmedName = dto.fullName.trim();
    const trimmedAddress = dto.address.trim();
    const trimmedIssuePlace = dto.issuePlace.trim();
    const { challenges, score } = await this.liveness.consume(
      userId,
      dto.livenessProof,
      dto.selfieImage,
    );

    const [ocrResult, faceMatch] = await Promise.all([
      this.cccdOcrService.extract(dto.frontImage, dto.backImage),
      this.faceMatchService.compareFaces(dto.frontImage, dto.selfieImage),
    ]);

    const result = await this.ekycProvider.verify({
      idNumber: dto.idNumber.trim(),
      fullName: trimmedName,
      dateOfBirth: dto.dateOfBirth,
      address: trimmedAddress,
      issueDate: dto.issueDate,
      issuePlace: trimmedIssuePlace,
      frontImage: dto.frontImage,
      backImage: dto.backImage,
      selfieImage: dto.selfieImage,
      livenessScore: score,
      ocrResult,
      faceMatch,
    });

    let record = await this.ekycRepo.findOne({ where: { userId } });
    if (!record) {
      record = this.ekycRepo.create({ userId });
    }

    record.idNumber = dto.idNumber.trim();
    record.fullName = trimmedName;
    record.dateOfBirth = dto.dateOfBirth;
    record.address = trimmedAddress;
    record.issueDate = dto.issueDate;
    record.issuePlace = trimmedIssuePlace;
    record.frontImage = dto.frontImage;
    record.backImage = dto.backImage;
    record.selfieImage = dto.selfieImage;
    record.livenessChallenges = challenges;
    record.ocrSnapshot = ocrResult as unknown as Record<string, unknown>;
    record.provider = result.provider;
    record.livenessScore = result.livenessScore;
    record.faceMatchScore = result.faceMatchScore;
    record.status = result.status;
    record.failureReason = result.failureReason;
    record.reviewReason = result.reviewReason;
    record.verifiedAt = result.status === EkycStatus.VERIFIED ? new Date() : null;

    const saved = await this.ekycRepo.save(record);
    return this.toView(saved);
  }

  async listForAdmin(query: AdminListEkycQueryDto): Promise<AdminEkycVerificationView[]> {
    const records = await this.ekycRepo.find({
      where: query.status ? { status: query.status } : {},
      order: { updatedAt: 'DESC' },
      take: 50,
    });

    return records.map((entity) => ({
      ...this.toView(entity),
      frontImage: entity.frontImage,
      backImage: entity.backImage,
      selfieImage: entity.selfieImage,
      ocrSnapshot: entity.ocrSnapshot,
    }));
  }

  async decideForAdmin(id: string, dto: AdminEkycDecisionDto): Promise<EkycVerificationView> {
    const record = await this.ekycRepo.findOne({ where: { id } });
    if (!record) {
      throw new AppException(HttpStatus.NOT_FOUND, 'EKYC_NOT_FOUND', 'Không tìm thấy hồ sơ eKYC');
    }

    record.status = dto.status;
    if (dto.status === EkycStatus.VERIFIED) {
      record.verifiedAt = new Date();
      record.failureReason = null;
      record.reviewReason = dto.reason?.trim() || null;
    } else {
      record.verifiedAt = null;
      record.failureReason = dto.reason?.trim() || 'Quản trị viên từ chối hồ sơ eKYC';
      record.reviewReason = null;
    }

    const saved = await this.ekycRepo.save(record);
    return this.toView(saved);
  }

  async deleteRejectedForAdmin(id: string): Promise<{ deleted: true; id: string }> {
    const record = await this.ekycRepo.findOne({ where: { id } });
    if (!record) {
      throw new AppException(HttpStatus.NOT_FOUND, 'EKYC_NOT_FOUND', 'Không tìm thấy hồ sơ eKYC');
    }
    if (record.status !== EkycStatus.REJECTED) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'ONLY_REJECTED_DELETABLE',
        'Chỉ được xóa các hồ sơ eKYC ở trạng thái Từ chối',
      );
    }

    await this.ekycRepo.delete({ id });
    return { deleted: true, id };
  }

  private toView(entity: EkycVerificationEntity): EkycVerificationView {
    return {
      id: entity.id,
      userId: entity.userId,
      idNumber: entity.idNumber,
      fullName: entity.fullName,
      dateOfBirth: entity.dateOfBirth,
      address: entity.address,
      issueDate: entity.issueDate,
      issuePlace: entity.issuePlace,
      livenessChallenges: Array.isArray(entity.livenessChallenges) ? entity.livenessChallenges : [],
      provider: entity.provider,
      livenessScore: entity.livenessScore,
      faceMatchScore: entity.faceMatchScore,
      status: entity.status,
      failureReason: entity.failureReason,
      reviewReason: entity.reviewReason,
      verifiedAt: entity.verifiedAt,
      updatedAt: entity.updatedAt,
    };
  }
}
