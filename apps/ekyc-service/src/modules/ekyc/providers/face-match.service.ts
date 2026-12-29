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
const BORDERLINE_MAX_DISTANCE = 0.5;

export function followsTurns(yaw: number[], first: 'left' | 'right') {
  const sign = first === 'left' ? 1 : -1;
  return (
    yaw.length === 3 &&
    yaw.every(Number.isFinite) &&
    Math.abs(yaw[0]) <= 0.13 &&
    (yaw[1] - yaw[0]) * sign >= 0.16 &&
    (yaw[2] - yaw[0]) * sign <= -0.16
  );
}

export type ScanMode = 'passive' | 'left' | 'right';
export type Assessment = {
  result: 'match' | 'retry' | 'mismatch' | 'step-up' | 'unavailable';
  score: number;
};
export function decideScan(scores: number[], yaw: number[], mode: ScanMode): Assessment {
  if (
    !Array.isArray(scores) ||
    scores.length !== 3 ||
    scores.some((v) => !Number.isFinite(v) || v < 0 || v > 1)
  )
    return { result: 'unavailable', score: 0 };
  const score = scores.reduce((a, b) => a + b, 0) / 3;
  const aligned =
    mode === 'passive'
      ? yaw.length === 3 && yaw.every((v) => Math.abs(v) <= 0.16)
      : followsTurns(yaw, mode);
  if (!aligned || scores.some((v) => v < 0.5) || score < 0.85) return { result: 'step-up', score };
  return { result: 'match', score };
}
@Injectable()
export class FaceMatchService {
  private readonly logger = new Logger(FaceMatchService.name);
  private loadPromise: Promise<void> | null = null;

  private ensureModelsLoaded(): Promise<void> {
    if (!this.loadPromise) {
      this.loadPromise = (async () => {
        await tf.setBackend('wasm');
        await tf.ready();
        const modelDir = path.join(
          process.cwd(),
          'node_modules',
          '@vladmandic',
          'face-api',
          'model',
        );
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

  // Raw (unmirrored) camera frames. Positive yaw is the user's left.
  async verifySession(reference: string, frames: string[], first: ScanMode) {
    return (await this.assess(reference, frames, first)).result;
  }
  async assess(reference: string, frames: string[], first: ScanMode): Promise<Assessment> {
    await this.ensureModelsLoaded();
    const known = await this.extractDescriptor(reference, false);
    if (!known) return { result: 'retry', score: 0 };
    const yaw: number[] = [];
    const samples = [];
    for (const frame of frames) {
      const raw = Buffer.from(frame.split(',')[1], 'base64');
      const { data, info } = await sharp(raw, { limitInputPixels: 2000000 })
        .rotate()
        .resize({ width: 480, height: 480, fit: 'inside', withoutEnlargement: true })
        .toColourspace('srgb')
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const tensor = tf.tensor3d(new Int32Array(data), [info.height, info.width, 3], 'int32');
      try {
        const detections = await faceapi
          .detectAllFaces(tensor, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.65 }))
          .withFaceLandmarks()
          .withFaceDescriptors();
        if (detections.length !== 1) return { result: 'retry', score: 0 };
        const face = detections[0],
          points = face.landmarks.positions;
        const left = points[36].x,
          right = points[45].x;
        if (right - left < 50) return { result: 'retry', score: 0 };
        const distance = faceapi.euclideanDistance(known, face.descriptor);
        if (!Number.isFinite(distance)) return { result: 'retry', score: 0 };
        if (distance > BORDERLINE_MAX_DISTANCE) return { result: 'mismatch', score: 0 };
        if (distance > SAME_PERSON_MAX_DISTANCE) return { result: 'retry', score: 0 };
        const { x, y, width, height } = face.detection.box;
        samples.push({
          width: info.width,
          height: info.height,
          box: [x, y, width, height],
          rgb: data.toString('base64'),
        });
        yaw.push((points[30].x - (left + right) / 2) / (right - left));
      } finally {
        tf.dispose(tensor);
      }
    }
    try {
      const url = process.env.LIVENESS_URL;
      if (!url || !process.env.INTERNAL_API_KEY) throw new Error();
      const response = await fetch(url + '/predict', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Key': process.env.INTERNAL_API_KEY,
        },
        body: JSON.stringify(samples),
        signal: AbortSignal.timeout(6000),
      });
      if (!response.ok) throw new Error();
      const data = (await response.json()) as { scores: number[] };
      return decideScan(data.scores, yaw, first);
    } catch {
      return { result: 'unavailable', score: 0 };
    }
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
