import { Injectable } from '@nestjs/common';
import { EkycStatus } from '@app/contracts';
import {
  EkycProvider,
  EkycVerifyInput,
  EkycVerifyResult,
  REQUIRED_LIVENESS_CHALLENGES,
} from './ekyc-provider.interface';

const IMAGE_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/i;
const MIN_IMAGE_BYTES = 100;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

@Injectable()
export class LocalEkycProvider implements EkycProvider {
  readonly name = 'local';

  async verify(input: EkycVerifyInput): Promise<EkycVerifyResult> {
    const front = this.inspectImage(input.frontImage, 'mặt trước CCCD');
    if (front.error) return this.rejected(front.error);

    const back = this.inspectImage(input.backImage, 'mặt sau CCCD');
    if (back.error) return this.rejected(back.error);

    const selfie = this.inspectImage(input.selfieImage, 'chân dung (selfie)');
    if (selfie.error) return this.rejected(selfie.error);

    if (input.frontImage === input.backImage || input.frontImage === input.selfieImage) {
      return this.rejected('Ảnh CCCD mặt trước, mặt sau và ảnh chân dung không được trùng lặp');
    }

    const birthDate = new Date(input.dateOfBirth);
    const issueDate = new Date(input.issueDate);
    const now = new Date();
    const age = now.getUTCFullYear() - birthDate.getUTCFullYear();
    if (Number.isNaN(birthDate.getTime()) || age < 18 || age > 80) {
      return this.rejected('Độ tuổi nhân viên chăm sóc không hợp lệ (yêu cầu từ 18 đến 80 tuổi)');
    }
    if (Number.isNaN(issueDate.getTime()) || issueDate > now || issueDate <= birthDate) {
      return this.rejected('Ngày cấp CCCD không hợp lệ');
    }

    const completedSet = new Set(input.livenessChallenges);
    const missingChallenges = REQUIRED_LIVENESS_CHALLENGES.filter((c) => !completedSet.has(c));

    const livenessBase = missingChallenges.length === 0 ? 0.91 : 0.72;
    const livenessScore = Number((livenessBase + (selfie.bytes % 8) / 100).toFixed(2));
    const faceMatchScore = input.faceMatch.similarityScore;

    if (input.faceMatch.outcome === 'MISMATCH') {
      return {
        provider: this.name,
        status: EkycStatus.REJECTED,
        livenessScore,
        faceMatchScore,
        failureReason:
          input.faceMatch.reason || 'Khuôn mặt trên ảnh chân dung không khớp với ảnh trên CCCD',
        reviewReason: null,
      };
    }

    const reviewReasons: string[] = [];

    if (input.faceMatch.outcome === 'NEEDS_REVIEW' && input.faceMatch.reason) {
      reviewReasons.push(input.faceMatch.reason);
    }

    if (missingChallenges.length > 0) {
      reviewReasons.push(
        `Chưa hoàn thành đủ 5 động tác quét khuôn mặt (thiếu: ${missingChallenges.join(', ')})`,
      );
    }

    const ocr = input.ocrResult;
    if (!ocr.idNumber && !ocr.fullName) {
      reviewReasons.push(
        'Hệ thống OCR chưa đọc được chữ/QR từ ảnh CCCD, vui lòng chụp lại rõ nét hơn',
      );
    } else {
      if (ocr.idNumber && ocr.idNumber !== input.idNumber) {
        reviewReasons.push(
          `Số CCCD xác nhận (${input.idNumber}) khác với dữ liệu quét OCR (${ocr.idNumber})`,
        );
      }
      if (ocr.fullName && normalizeText(ocr.fullName) !== normalizeText(input.fullName)) {
        reviewReasons.push(
          `Họ tên xác nhận (${input.fullName}) khác với dữ liệu quét OCR (${ocr.fullName})`,
        );
      }
    }

    if (livenessScore < 0.85) {
      reviewReasons.push('Điểm liveness chưa đạt yêu cầu, vui lòng thực hiện lại');
    }

    if (reviewReasons.length > 0) {
      return {
        provider: this.name,
        status: EkycStatus.REJECTED,
        livenessScore,
        faceMatchScore,
        failureReason: reviewReasons.join('; '),
        reviewReason: null,
      };
    }

    return {
      provider: this.name,
      status: EkycStatus.VERIFIED,
      livenessScore,
      faceMatchScore,
      failureReason: null,
      reviewReason: null,
    };
  }

  private inspectImage(dataUrl: string, label: string): { bytes: number; error?: string } {
    const match = IMAGE_DATA_URL_RE.exec(dataUrl.trim());
    if (!match) {
      return { bytes: 0, error: `Ảnh ${label} không đúng định dạng base64 (JPEG/PNG/WEBP)` };
    }

    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length < MIN_IMAGE_BYTES) {
      return { bytes: buffer.length, error: `Ảnh ${label} quá nhỏ hoặc không đủ độ phân giải` };
    }
    if (buffer.length > MAX_IMAGE_BYTES) {
      return { bytes: buffer.length, error: `Ảnh ${label} vượt quá dung lượng tối đa 4MB` };
    }

    return { bytes: buffer.length };
  }

  private rejected(failureReason: string): EkycVerifyResult {
    return {
      provider: this.name,
      status: EkycStatus.REJECTED,
      livenessScore: 0,
      faceMatchScore: 0,
      failureReason,
      reviewReason: null,
    };
  }
}
