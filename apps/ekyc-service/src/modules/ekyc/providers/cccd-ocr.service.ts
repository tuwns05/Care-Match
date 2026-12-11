import * as fs from 'fs';
import * as path from 'path';
import { Injectable, Logger } from '@nestjs/common';
import jsQR from 'jsqr';
import sharp, { type Sharp } from 'sharp';
import { createWorker, type Worker } from 'tesseract.js';
import { readBarcodes } from 'zxing-wasm';

export interface CccdOcrResult {
  idNumber: string | null;
  fullName: string | null;
  dateOfBirth: string | null;
  address: string | null;
  issueDate: string | null;
  issuePlace: string | null;
  ocrSource: 'qr' | 'ocr' | 'qr+ocr' | 'partial';
  warnings: string[];
}

const IMAGE_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/i;
const DEFAULT_ISSUE_PLACE = 'Cục trưởng Cục Cảnh sát QLHC về TTXH';
const TESSDATA_CACHE_DIR = path.join(process.cwd(), 'apps', 'ekyc-service', '.tessdata');

const STOP_LABEL_FRAGMENTS = [
  'ngay sinh',
  'date of birth',
  'gioi tinh',
  'nationality',
  'quoc tich',
  'que quan',
  'place of origin',
  'noi thuong tru',
  'place of residence',
  'co gia tri',
  'date of expiry',
  'dac diem',
  'personal identification',
];

const ADDRESS_KEYWORD_RE =
  /\b(kv|khu vuc|thon|xom|ap|to|khu|duong|pho|phuong|xa|thi tran|quan|huyen|thi xa|thixa|thanh pho|tp|tinh)\b/i;

function normalizeAscii(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function isStopLabel(line: string): boolean {
  const norm = normalizeAscii(line);
  return STOP_LABEL_FRAGMENTS.some((frag) => norm.includes(frag));
}

function cleanNameCandidate(raw: string | undefined): string | null {
  if (!raw) return null;
  let cleaned = raw
    .replace(/^[^A-Za-zÀ-ỹ]+/, '')
    .replace(/[^A-Za-zÀ-ỹ\s'.-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip stray single-letter OCR noise at start or end (e.g. "H NGUYỄN VĂN AN" -> "NGUYỄN VĂN AN")
  cleaned = cleaned
    .replace(/^[A-Za-zÀ-ỹ]\s+(?=[A-Za-zÀ-ỹ]{2,}\s+[A-Za-zÀ-ỹ]{2,})/, '')
    .replace(/\s+[A-Za-zÀ-ỹ]$/, '')
    .trim();

  if (cleaned.length < 3) return null;
  if (/\d/.test(cleaned)) return null;
  const letters = cleaned.replace(/[^A-Za-zÀ-ỹ]/g, '');
  if (letters.length < 2) return null;
  if (isStopLabel(cleaned)) return null;
  return cleaned;
}

function stripAddressLabel(line: string): string {
  const resMatch =
    /(?:place\s*of\s*residence|residence|n[oơ]i\s*th[uư][oơo]ng\s*tr[uú]|th[uư][oơo]ng\s*tr[uú])\s*[:\-/]?\s*/i.exec(
      line,
    );
  if (resMatch) {
    return line
      .slice(resMatch.index + resMatch[0].length)
      .replace(/^[\s:/-]+/, '')
      .trim();
  }
  const colonIdx = line.indexOf(':');
  if (colonIdx !== -1) {
    return line.slice(colonIdx + 1).trim();
  }
  return line.trim();
}

function cleanAddressSegment(raw: string, isContinuation: boolean): string | null {
  let seg = stripAddressLabel(raw)
    // Remove portrait/chip noise like "SLL; 02892990" or standalone >= 5-digit numbers
    .replace(/\b[A-Za-z]{1,4};\s*\d{4,}\b/g, ' ')
    .replace(/\b[A-Z]{2,4};\s*/g, ' ')
    .replace(/\b\d{5,}\b/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[,\s;.-]+|[,\s;.-]+$/g, '')
    .trim();

  if (!seg || seg.replace(/[^A-Za-zÀ-ỹ0-9]/g, '').length < 3) {
    return null;
  }

  if (isContinuation) {
    const norm = normalizeAscii(seg);
    const hasAddressKeyword = ADDRESS_KEYWORD_RE.test(norm);
    const hasVietnameseDiacritics = /[À-ỹ]/.test(seg);
    // Reject bottom-left expiry/portrait noise like "08. Tet NNT ce"
    if (/^\d{1,2}\.\s/.test(seg) && !hasAddressKeyword) {
      return null;
    }
    if (!hasAddressKeyword && !hasVietnameseDiacritics) {
      return null;
    }
  }

  return seg;
}

function parseDdmmyyyyToIso(raw: string | undefined): string | null {
  if (!raw) return null;
  const norm = normalizeAscii(raw);
  const vnDate = /ngay\s*(\d{1,2})\s*thang\s*(\d{1,2})\s*nam\s*(\d{4})/.exec(norm);
  if (vnDate) {
    const dd = vnDate[1].padStart(2, '0');
    const mm = vnDate[2].padStart(2, '0');
    const yyyy = vnDate[3];
    const iso = `${yyyy}-${mm}-${dd}`;
    const d = new Date(iso);
    if (!Number.isNaN(d.getTime())) return iso;
  }
  const slash = /(\d{2})[/\-.](\d{2})[/\-.](\d{4})/.exec(raw);
  if (slash) {
    const iso = `${slash[3]}-${slash[2]}-${slash[1]}`;
    const d = new Date(iso);
    if (!Number.isNaN(d.getTime())) return iso;
  }
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 8) {
    const dd = digits.slice(0, 2);
    const mm = digits.slice(2, 4);
    const yyyy = digits.slice(4, 8);
    const iso = `${yyyy}-${mm}-${dd}`;
    const d = new Date(iso);
    if (!Number.isNaN(d.getTime())) return iso;
  }
  return null;
}

@Injectable()
export class CccdOcrService {
  private readonly logger = new Logger(CccdOcrService.name);

  async extract(frontImage: string, backImage: string): Promise<CccdOcrResult> {
    const warnings: string[] = [];
    let idNumber: string | null = null;
    let fullName: string | null = null;
    let dateOfBirth: string | null = null;
    let address: string | null = null;
    let issueDate: string | null = null;
    let issuePlace: string | null = null;
    let usedQr = false;
    let usedOcr = false;

    const frontBuf = this.decodeBase64Buffer(frontImage);
    const backBuf = this.decodeBase64Buffer(backImage);

    if (frontBuf) {
      const qrText = await this.decodeQrFromBuffer(frontBuf);
      if (qrText) {
        const parsedQr = this.parseVietnameseCccdQr(qrText);
        if (parsedQr) {
          usedQr = true;
          idNumber = parsedQr.idNumber;
          fullName = parsedQr.fullName;
          dateOfBirth = parsedQr.dateOfBirth;
          address = parsedQr.address;
          issueDate = parsedQr.issueDate;
        }
      }
    }

    const needsFrontOcr = !idNumber || !fullName || !dateOfBirth || !address;
    const needsBackOcr = !issueDate || !issuePlace;

    if (frontBuf && needsFrontOcr) {
      const frontText = await this.runTesseractWithTimeout(frontBuf, 8000);
      if (frontText) {
        usedOcr = true;
        const parsedFront = this.parseFrontOcrText(frontText);
        idNumber = idNumber || parsedFront.idNumber;
        fullName = fullName || parsedFront.fullName;
        dateOfBirth = dateOfBirth || parsedFront.dateOfBirth;
        address = address || parsedFront.address;
      }
    }

    if (backBuf && needsBackOcr) {
      const backText = await this.runTesseractWithTimeout(backBuf, 8000);
      if (backText) {
        usedOcr = true;
        const parsedBack = this.parseBackOcrText(backText);
        issueDate = issueDate || parsedBack.issueDate;
        issuePlace = issuePlace || parsedBack.issuePlace;
      }
    }

    if ((usedQr || idNumber) && !issuePlace) {
      issuePlace = DEFAULT_ISSUE_PLACE;
    }

    if (!idNumber || !fullName) {
      warnings.push(
        'Không đọc được đầy đủ mã QR/chữ từ ảnh CCCD. Vui lòng kiểm tra và điền chính xác thông tin bên dưới.',
      );
    }

    const ocrSource: CccdOcrResult['ocrSource'] =
      usedQr && usedOcr ? 'qr+ocr' : usedQr ? 'qr' : usedOcr && idNumber ? 'ocr' : 'partial';

    return {
      idNumber,
      fullName,
      dateOfBirth,
      address,
      issueDate,
      issuePlace,
      ocrSource,
      warnings,
    };
  }

  private decodeBase64Buffer(dataUrl: string): Buffer | null {
    const match = IMAGE_DATA_URL_RE.exec(dataUrl.trim());
    if (!match) return null;
    try {
      const buf = Buffer.from(match[2], 'base64');
      return buf.length >= 100 ? buf : null;
    } catch {
      return null;
    }
  }

  private async runJsQrOnPipeline(pipeline: Sharp): Promise<string | null> {
    try {
      const { data, info } = await pipeline
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const qr = jsQR(new Uint8ClampedArray(data), info.width, info.height, {
        inversionAttempts: 'attemptBoth',
      });
      return qr?.data || null;
    } catch {
      return null;
    }
  }

  private async runZxingOnPngBuffer(pngBuf: Buffer): Promise<string | null> {
    try {
      const results = await readBarcodes(new Uint8Array(pngBuf), {
        formats: ['QRCode'],
        tryHarder: true,
        tryRotate: true,
        tryInvert: true,
        tryDownscale: true,
      });
      return results.find((r) => r.text)?.text || null;
    } catch {
      return null;
    }
  }

  private async decodeQrFromBuffer(imageBuf: Buffer): Promise<string | null> {
    try {
      // Auto-apply EXIF rotation so vertical phone uploads are upright
      const orientedBuf = await sharp(imageBuf).rotate().png().toBuffer();

      const zxingDirect = await this.runZxingOnPngBuffer(orientedBuf);
      if (zxingDirect) return zxingDirect;

      const direct = await this.runJsQrOnPipeline(sharp(orientedBuf));
      if (direct) return direct;

      const meta = await sharp(orientedBuf).metadata();
      const width = meta.width || 0;
      const height = meta.height || 0;
      if (width < 200 || height < 150) return null;

      const regions = [
        {
          left: Math.floor(width * 0.45),
          top: 0,
          width: Math.max(80, width - Math.floor(width * 0.45)),
          height: Math.max(80, Math.floor(height * 0.65)),
        },
        {
          left: Math.floor(width * 0.58),
          top: 0,
          width: Math.max(80, width - Math.floor(width * 0.58)),
          height: Math.max(80, Math.floor(height * 0.55)),
        },
      ];

      for (const region of regions) {
        const upscaledPng = await sharp(orientedBuf)
          .extract(region)
          .resize({ width: region.width * 2 })
          .grayscale()
          .normalize()
          .sharpen()
          .png()
          .toBuffer();

        const zxingCrop = await this.runZxingOnPngBuffer(upscaledPng);
        if (zxingCrop) return zxingCrop;

        const foundUpscaled = await this.runJsQrOnPipeline(sharp(upscaledPng));
        if (foundUpscaled) return foundUpscaled;

        for (const thresholdVal of [110, 140, 170]) {
          const thresholded = sharp(upscaledPng).threshold(thresholdVal);
          const foundThresh = await this.runJsQrOnPipeline(thresholded);
          if (foundThresh) return foundThresh;
        }
      }

      return null;
    } catch {
      return null;
    }
  }

  private parseVietnameseCccdQr(qrText: string): {
    idNumber: string | null;
    fullName: string | null;
    dateOfBirth: string | null;
    address: string | null;
    issueDate: string | null;
  } | null {
    const parts = qrText.split('|').map((p) => p.trim());
    if (parts.length < 6 || !/^\d{12}$/.test(parts[0])) {
      return null;
    }
    return {
      idNumber: parts[0],
      fullName: parts[2] || null,
      dateOfBirth: parseDdmmyyyyToIso(parts[3]),
      address: parts[5] || null,
      issueDate: parseDdmmyyyyToIso(parts[6]),
    };
  }

  private async runTesseractWithTimeout(imageBuf: Buffer, timeoutMs: number): Promise<string | null> {
    let worker: Worker | undefined;
    let timer: NodeJS.Timeout | undefined;
    try {
      fs.mkdirSync(TESSDATA_CACHE_DIR, { recursive: true });
      const baseMeta = await sharp(imageBuf).rotate().metadata();
      const targetWidth = Math.max(1400, baseMeta.width || 1400);
      const normalizedBuf = await sharp(imageBuf)
        .rotate()
        .resize({ width: targetWidth, withoutEnlargement: false })
        .grayscale()
        .normalize()
        .sharpen()
        .png()
        .toBuffer();

      const ocrPromise = (async () => {
        const w = await createWorker(['vie', 'eng'], 1, {
          cachePath: TESSDATA_CACHE_DIR,
          logger: () => undefined,
        });
        worker = w;
        const result = await w.recognize(normalizedBuf);
        return result.data?.text || '';
      })();
      const timeoutPromise = new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      });
      return await Promise.race([ocrPromise, timeoutPromise]);
    } catch (err) {
      this.logger.debug(`Tesseract OCR fallback skipped: ${err instanceof Error ? err.message : 'error'}`);
      return null;
    } finally {
      if (timer) clearTimeout(timer);
      const activeWorker = worker as Worker | undefined;
      if (activeWorker) {
        await activeWorker.terminate().catch(() => undefined);
      }
    }
  }

  parseFrontOcrText(text: string): {
    idNumber: string | null;
    fullName: string | null;
    dateOfBirth: string | null;
    address: string | null;
  } {
    const idMatch = /\b(\d{12})\b/.exec(text);
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    let fullName: string | null = null;
    let dateOfBirth: string | null = null;
    let address: string | null = null;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const norm = normalizeAscii(line);

      if (!fullName && (norm.includes('full name') || norm.includes('ho va ten'))) {
        const colonIdx = line.indexOf(':');
        const inlineRaw = colonIdx !== -1 ? line.slice(colonIdx + 1) : '';
        fullName =
          cleanNameCandidate(inlineRaw) ||
          cleanNameCandidate(lines[i + 1]) ||
          cleanNameCandidate(lines[i + 2]);
      }

      if (!dateOfBirth && (norm.includes('date of birth') || norm.includes('ngay sinh'))) {
        dateOfBirth = parseDdmmyyyyToIso(line) || parseDdmmyyyyToIso(lines[i + 1]);
      }

      if (
        !address &&
        (norm.includes('place of residence') ||
          norm.includes('noi thuong tru') ||
          norm.includes('thuomg tru') ||
          norm.includes('thuong tru'))
      ) {
        const parts: string[] = [];
        const firstPart = cleanAddressSegment(line, false);
        if (firstPart) {
          parts.push(firstPart);
        }
        for (let j = i + 1; j <= Math.min(i + 2, lines.length - 1); j++) {
          const nextLine = lines[j];
          if (isStopLabel(nextLine)) break;
          const cleanedNext = cleanAddressSegment(nextLine, true);
          if (cleanedNext) {
            parts.push(cleanedNext);
          }
        }
        if (parts.length > 0) {
          address = parts.join(', ');
        }
      }
    }

    return {
      idNumber: idMatch ? idMatch[1] : null,
      fullName,
      dateOfBirth,
      address,
    };
  }

  parseBackOcrText(text: string): {
    issueDate: string | null;
    issuePlace: string | null;
  } {
    const issueDate = parseDdmmyyyyToIso(text);
    const norm = normalizeAscii(text);
    let issuePlace: string | null = null;
    if (norm.includes('canh sat') || norm.includes('qlhc') || norm.includes('police')) {
      issuePlace = DEFAULT_ISSUE_PLACE;
    } else if (norm.includes('bo cong an')) {
      issuePlace = 'Bộ Công an';
    }
    return { issueDate, issuePlace };
  }
}
