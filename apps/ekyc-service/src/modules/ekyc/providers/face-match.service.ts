import * as path from 'path';
import { Injectable, Logger } from '@nestjs/common';
import sharp from 'sharp';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const tf = require('@tensorflow/tfjs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
require('@tensorflow/tfjs-backend-wasm');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const faceapi = require('@vladmandic/face-api/dist/face-api.node-wasm.js');

export type FaceMatchOutcome = 'MATCH' | 'NEEDS_REVIEW' | 'MISMATCH';

export interface FaceMatchResult {
  frontFaceDetected: boolean;
  selfieFaceDetected: boolean;
  distance: number | null;
  similarityScore: number;
  outcome: FaceMatchOutcome;
  reason: string | null;
}

const IMAGE_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/i;
const SAME_PERSON_MAX_DISTANCE = 0.43;
const BORDERLINE_MAX_DISTANCE = 0.50;

@Injectable()
export class FaceMatchService {
  private readonly logger = new Logger(FaceMatchService.name);
  private loadPromise: Promise<void> | null = null;

  private ensureModelsLoaded(): Promise<void> {
    if (!this.loadPromise) {
      this.loadPromise = (async () => {
        await tf.setBackend('wasm');
        await tf.ready();
        const modelDir = path.join(process.cwd(), 'node_modules', '@vladmandic', 'face-api', 'model');
        await faceapi.nets.ssdMobilenetv1.loadFromDisk(modelDir);
        await faceapi.nets.faceLandmark68Net.loadFromDisk(modelDir);
        await faceapi.nets.faceRecognitionNet.loadFromDisk(modelDir);
      })().catch((err) => {
        this.loadPromise = null;
        throw err;
      });
    }
    return this.loadPromise;
  }

  async compareFaces(frontImage: string, selfieImage: string): Promise<FaceMatchResult> {
    try {
      await this.ensureModelsLoaded();
      const [frontDesc, selfieDesc] = await Promise.all([
        this.extractDescriptor(frontImage, true),
        this.extractDescriptor(selfieImage, false),
      ]);

      if (!frontDesc || !selfieDesc) {
        const missingParts: string[] = [];
        if (!frontDesc) missingParts.push('ảnh mặt trước CCCD');
        if (!selfieDesc) missingParts.push('ảnh chân dung (selfie)');
        return {
          frontFaceDetected: Boolean(frontDesc),
          selfieFaceDetected: Boolean(selfieDesc),
          distance: null,
          similarityScore: 0,
          outcome: 'NEEDS_REVIEW',
          reason: `Không phát hiện rõ khuôn mặt trên ${missingParts.join(' và ')} — chuyển Admin đối chiếu thủ công`,
        };
      }

      const distance = Number(faceapi.euclideanDistance(frontDesc, selfieDesc));
      const classified = this.classifyDistance(distance);

      return {
        frontFaceDetected: true,
        selfieFaceDetected: true,
        distance: Number(distance.toFixed(4)),
        similarityScore: classified.similarityScore,
        outcome: classified.outcome,
        reason: classified.reason,
      };
    } catch (err) {
      this.logger.warn(
        `Face comparison fallback to manual review: ${err instanceof Error ? err.message : 'unknown'}`,
      );
      return {
        frontFaceDetected: false,
        selfieFaceDetected: false,
        distance: null,
        similarityScore: 0,
        outcome: 'NEEDS_REVIEW',
        reason: 'Không thể đối chiếu khuôn mặt tự động — chuyển Admin kiểm tra thủ công',
      };
    }
  }

  classifyDistance(distance: number): {
    similarityScore: number;
    outcome: FaceMatchOutcome;
    reason: string | null;
  } {
    const similarityScore = Number(
      Math.max(0, Math.min(1, 1 - Math.max(0, distance - 0.15) / 0.85)).toFixed(2),
    );
    const pct = Math.round(similarityScore * 100);

    if (distance <= SAME_PERSON_MAX_DISTANCE) {
      return {
        similarityScore,
        outcome: 'MATCH',
        reason: null,
      };
    }

    if (distance <= BORDERLINE_MAX_DISTANCE) {
      return {
        similarityScore,
        outcome: 'NEEDS_REVIEW',
        reason: `Độ tương đồng khuôn mặt ở mức nghi ngờ (${pct}%) — chuyển Admin đối chiếu thủ công`,
      };
    }

    return {
      similarityScore,
      outcome: 'MISMATCH',
      reason: `Khuôn mặt trên ảnh chân dung không khớp với ảnh trên CCCD (độ khớp ${pct}%)`,
    };
  }

  private async extractDescriptor(
    dataUrl: string,
    preferLeftPortraitCrop: boolean,
  ): Promise<Float32Array | null> {
    const match = IMAGE_DATA_URL_RE.exec(dataUrl.trim());
    if (!match) return null;
    const rawBuf = Buffer.from(match[2], 'base64');
    if (rawBuf.length < 100) return null;

    const orientedBuf = await sharp(rawBuf).rotate().png().toBuffer();
    const meta = await sharp(orientedBuf).metadata();
    const width = meta.width || 0;
    const height = meta.height || 0;

    if (preferLeftPortraitCrop && width >= 240 && height >= 160) {
      const cropW = Math.max(120, Math.floor(width * 0.52));
      const cropBuf = await sharp(orientedBuf)
        .extract({ left: 0, top: 0, width: cropW, height })
        .resize({ width: Math.max(480, cropW), withoutEnlargement: false })
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

      const descFromCrop = await this.detectDescriptorFromRaw(
        cropBuf.data,
        cropBuf.info.width,
        cropBuf.info.height,
      );
      if (descFromCrop) return descFromCrop;
    }

    const full = await sharp(orientedBuf)
      .resize({ width: 960, withoutEnlargement: true })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    return this.detectDescriptorFromRaw(full.data, full.info.width, full.info.height);
  }

  private async detectDescriptorFromRaw(
    rgbData: Buffer,
    width: number,
    height: number,
  ): Promise<Float32Array | null> {
    const tensor = tf.tensor3d(new Int32Array(rgbData), [height, width, 3], 'int32');
    try {
      const detection = await faceapi
        .detectSingleFace(tensor, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.35 }))
        .withFaceLandmarks()
        .withFaceDescriptor();
      return detection?.descriptor ? new Float32Array(detection.descriptor) : null;
    } finally {
      tf.dispose(tensor);
    }
  }
}
