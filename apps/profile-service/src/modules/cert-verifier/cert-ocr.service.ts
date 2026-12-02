import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import sharp from 'sharp';
import { createWorker, type Worker } from 'tesseract.js';
import { AppException } from '@app/common';
import { normalizeCertNumber } from './cert-verifier.utils';

export interface CertOcrResult {
  certNumber: string | null;
  issuingAuthority: string | null;
  rawText: string;
  confidence: 'high' | 'medium' | 'low';
  warnings: string[];
}

const IMAGE_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i;

interface ProvinceEntry {
  code: string;
  authority: string;
  headerPattern: RegExp;
}

const PROVINCE_ENTRIES: ProvinceEntry[] = [
  { code: 'BYT', authority: 'Bộ Y tế', headerPattern: /\bBO\s*Y\s*TE\b/ },
  { code: 'HNO', authority: 'Sở Y tế TP. Hà Nội', headerPattern: /\bHA\s*NOI\b/ },
  { code: 'HCM', authority: 'Sở Y tế TP. Hồ Chí Minh', headerPattern: /\bHO\s*CHI\s*MINH\b|\bTP\.?\s*HCM\b/ },
  { code: 'BRVT', authority: 'Sở Y tế tỉnh Bà Rịa - Vũng Tàu', headerPattern: /\bBA\s*RIA\b|\bV[UO]NG\s*TAU\b/ },
  { code: 'BDU', authority: 'Sở Y tế tỉnh Bình Dương', headerPattern: /\bBINH\s*DUONG\b/ },
  { code: 'DNA', authority: 'Sở Y tế tỉnh Đồng Nai', headerPattern: /\bDONG\s*NAI\b/ },
  { code: 'DNG', authority: 'Sở Y tế TP. Đà Nẵng', headerPattern: /\bDA\s*NANG\b/ },
  { code: 'HPG', authority: 'Sở Y tế TP. Hải Phòng', headerPattern: /\bHAI\s*PHONG\b/ },
  { code: 'CTO', authority: 'Sở Y tế TP. Cần Thơ', headerPattern: /\bCAN\s*THO\b/ },
  { code: 'AGI', authority: 'Sở Y tế tỉnh An Giang', headerPattern: /\bAN\s*GIANG\b/ },
  { code: 'BGI', authority: 'Sở Y tế tỉnh Bắc Giang', headerPattern: /\bBAC\s*GIANG\b/ },
  { code: 'BKA', authority: 'Sở Y tế tỉnh Bắc Kạn', headerPattern: /\bBAC\s*KAN\b/ },
  { code: 'BLI', authority: 'Sở Y tế tỉnh Bạc Liêu', headerPattern: /\bBAC\s*LIEU\b/ },
  { code: 'BNI', authority: 'Sở Y tế tỉnh Bắc Ninh', headerPattern: /\bBAC\s*NINH\b/ },
  { code: 'BTR', authority: 'Sở Y tế tỉnh Bến Tre', headerPattern: /\bBEN\s*TRE\b/ },
  { code: 'BDH', authority: 'Sở Y tế tỉnh Bình Định', headerPattern: /\bBINH\s*DINH\b/ },
  { code: 'BPH', authority: 'Sở Y tế tỉnh Bình Phước', headerPattern: /\bBINH\s*PHUOC\b/ },
  { code: 'BTH', authority: 'Sở Y tế tỉnh Bình Thuận', headerPattern: /\bBINH\s*THUAN\b/ },
  { code: 'CMA', authority: 'Sở Y tế tỉnh Cà Mau', headerPattern: /\bCA\s*MAU\b/ },
  { code: 'CBA', authority: 'Sở Y tế tỉnh Cao Bằng', headerPattern: /\bCAO\s*BANG\b/ },
  { code: 'DLA', authority: 'Sở Y tế tỉnh Đắk Lắk', headerPattern: /\bDAK\s*LAK\b|\bDAC\s*LAC\b/ },
  { code: 'DNO', authority: 'Sở Y tế tỉnh Đắk Nông', headerPattern: /\bDAK\s*NONG\b/ },
  { code: 'DBI', authority: 'Sở Y tế tỉnh Điện Biên', headerPattern: /\bDIEN\s*BIEN\b/ },
  { code: 'DTH', authority: 'Sở Y tế tỉnh Đồng Tháp', headerPattern: /\bDONG\s*THAP\b/ },
  { code: 'GLA', authority: 'Sở Y tế tỉnh Gia Lai', headerPattern: /\bGIA\s*LAI\b/ },
  { code: 'HGA', authority: 'Sở Y tế tỉnh Hà Giang', headerPattern: /\bHA\s*GIANG\b/ },
  { code: 'HNA', authority: 'Sở Y tế tỉnh Hà Nam', headerPattern: /\bHA\s*NAM\b/ },
  { code: 'HTI', authority: 'Sở Y tế tỉnh Hà Tĩnh', headerPattern: /\bHA\s*TINH\b/ },
  { code: 'HDU', authority: 'Sở Y tế tỉnh Hải Dương', headerPattern: /\bHAI\s*DUONG\b/ },
  { code: 'HGI', authority: 'Sở Y tế tỉnh Hậu Giang', headerPattern: /\bHAU\s*GIANG\b/ },
  { code: 'HBI', authority: 'Sở Y tế tỉnh Hòa Bình', headerPattern: /\bHOA\s*BINH\b/ },
  { code: 'HYE', authority: 'Sở Y tế tỉnh Hưng Yên', headerPattern: /\bHUNG\s*YEN\b/ },
  { code: 'KHO', authority: 'Sở Y tế tỉnh Khánh Hòa', headerPattern: /\bKHANH\s*HOA\b/ },
  { code: 'KGI', authority: 'Sở Y tế tỉnh Kiên Giang', headerPattern: /\bKIEN\s*GIANG\b/ },
  { code: 'KTU', authority: 'Sở Y tế tỉnh Kon Tum', headerPattern: /\bKON\s*TUM\b/ },
  { code: 'LCH', authority: 'Sở Y tế tỉnh Lai Châu', headerPattern: /\bLAI\s*CHAU\b/ },
  { code: 'LDO', authority: 'Sở Y tế tỉnh Lâm Đồng', headerPattern: /\bLAM\s*DONG\b/ },
  { code: 'LSN', authority: 'Sở Y tế tỉnh Lạng Sơn', headerPattern: /\bLANG\s*SON\b/ },
  { code: 'LCA', authority: 'Sở Y tế tỉnh Lào Cai', headerPattern: /\bLAO\s*CAI\b/ },
  { code: 'LAN', authority: 'Sở Y tế tỉnh Long An', headerPattern: /\bLONG\s*AN\b/ },
  { code: 'NDI', authority: 'Sở Y tế tỉnh Nam Định', headerPattern: /\bNAM\s*DINH\b/ },
  { code: 'NAN', authority: 'Sở Y tế tỉnh Nghệ An', headerPattern: /\bNGHE\s*AN\b/ },
  { code: 'NBI', authority: 'Sở Y tế tỉnh Ninh Bình', headerPattern: /\bNINH\s*BINH\b/ },
  { code: 'NTH', authority: 'Sở Y tế tỉnh Ninh Thuận', headerPattern: /\bNINH\s*THUAN\b/ },
  { code: 'PTH', authority: 'Sở Y tế tỉnh Phú Thọ', headerPattern: /\bPHU\s*THO\b/ },
  { code: 'PYE', authority: 'Sở Y tế tỉnh Phú Yên', headerPattern: /\bPHU\s*YEN\b/ },
  { code: 'QBI', authority: 'Sở Y tế tỉnh Quảng Bình', headerPattern: /\bQUANG\s*BINH\b/ },
  { code: 'QNA', authority: 'Sở Y tế tỉnh Quảng Nam', headerPattern: /\bQUANG\s*NAM\b/ },
  { code: 'QNG', authority: 'Sở Y tế tỉnh Quảng Ngãi', headerPattern: /\bQUANG\s*NGAI\b/ },
  { code: 'QNI', authority: 'Sở Y tế tỉnh Quảng Ninh', headerPattern: /\bQUANG\s*NINH\b/ },
  { code: 'QTR', authority: 'Sở Y tế tỉnh Quảng Trị', headerPattern: /\bQUANG\s*TRI\b/ },
  { code: 'STR', authority: 'Sở Y tế tỉnh Sóc Trăng', headerPattern: /\bSOC\s*TRANG\b/ },
  { code: 'SLA', authority: 'Sở Y tế tỉnh Sơn La', headerPattern: /\bSON\s*LA\b/ },
  { code: 'TNI', authority: 'Sở Y tế tỉnh Tây Ninh', headerPattern: /\bTAY\s*NINH\b/ },
  { code: 'TBI', authority: 'Sở Y tế tỉnh Thái Bình', headerPattern: /\bTHAI\s*BINH\b/ },
  { code: 'TNG', authority: 'Sở Y tế tỉnh Thái Nguyên', headerPattern: /\bTHAI\s*NGUYEN\b/ },
  { code: 'THA', authority: 'Sở Y tế tỉnh Thanh Hóa', headerPattern: /\bTHANH\s*HOA\b/ },
  { code: 'TTH', authority: 'Sở Y tế TP. Huế', headerPattern: /\bTHUA\s*THIEN\b|\bTP\.?\s*HUE\b/ },
  { code: 'TGI', authority: 'Sở Y tế tỉnh Tiền Giang', headerPattern: /\bTIEN\s*GIANG\b/ },
  { code: 'TVI', authority: 'Sở Y tế tỉnh Trà Vinh', headerPattern: /\bTRA\s*VINH\b/ },
  { code: 'TQU', authority: 'Sở Y tế tỉnh Tuyên Quang', headerPattern: /\bTUYEN\s*QUANG\b/ },
  { code: 'VLO', authority: 'Sở Y tế tỉnh Vĩnh Long', headerPattern: /\bVINH\s*LONG\b/ },
  { code: 'VPH', authority: 'Sở Y tế tỉnh Vĩnh Phúc', headerPattern: /\bVINH\s*PHUC\b/ },
  { code: 'YBA', authority: 'Sở Y tế tỉnh Yên Bái', headerPattern: /\bYEN\s*BAI\b/ },
];

const PROVINCE_BY_CODE = new Map<string, ProvinceEntry>(
  PROVINCE_ENTRIES.map((entry) => [entry.code, entry]),
);
// Common shorthand aliases
PROVINCE_BY_CODE.set('HN', PROVINCE_BY_CODE.get('HNO')!);
PROVINCE_BY_CODE.set('VT', PROVINCE_BY_CODE.get('BRVT')!);

function toUpperAscii(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'D')
    .toUpperCase();
}

function fixOcrDigits(raw: string): string {
  let digits = raw
    .replace(/[OoQD]/g, '0')
    .replace(/[Il|!]/g, '1')
    .replace(/[Zz]/g, '2')
    .replace(/[Ss]/g, '5')
    .replace(/[Bb]/g, '8')
    .replace(/\D/g, '');

  // Strip glued "Số" OCR artifact: e.g. "56001529" -> "001529", "50001529" -> "001529"
  if (digits.length === 8 && /^(?:56|50|58|86)00\d{4}$/.test(digits)) {
    digits = digits.slice(2);
  } else if (digits.length === 7 && /^[56]00\d{4}$/.test(digits)) {
    // e.g. "6004115" ("ố" glued onto "004115") -> "004115"
    digits = digits.slice(1);
  }

  return digits;
}

function fixOcrSuffix(raw: string): 'CCHN' | 'GPHN' {
  const upper = raw.toUpperCase().replace(/[^A-Z]/g, '');
  if (upper.startsWith('G') || upper.includes('GP')) {
    return 'GPHN';
  }
  return 'CCHN';
}

function extractHeaderSection(rawText: string): string {
  const normalized = toUpperAscii(rawText);
  const titleIdx = normalized.search(/CHUNG\s*CHI\s*HANH\s*NGH|GIAY\s*PHEP\s*HANH\s*NGH/);
  if (titleIdx > 0) {
    return normalized.slice(0, titleIdx);
  }
  return normalized.split('\n').slice(0, 6).join('\n');
}

export function detectProvinceFromHeader(rawText: string): ProvinceEntry | null {
  const header = extractHeaderSection(rawText);
  const isProvincialHeader = /\bUBND\b|\bSO\s*Y\s*TE\b|\bSOY\s*TE\b|\bSOYTE\b/.test(header);

  // Check all 63 provinces first (excluding BYT) so "UBND TỈNH ..." always wins
  for (const entry of PROVINCE_ENTRIES) {
    if (entry.code === 'BYT') continue;
    if (entry.headerPattern.test(header)) {
      return entry;
    }
  }

  // Only identify as Ministry of Health (BYT) if header says BO Y TE and NOT UBND/SO Y TE
  if (!isProvincialHeader && /\bBO\s*Y\s*TE\b/.test(header)) {
    return PROVINCE_BY_CODE.get('BYT') ?? null;
  }

  return null;
}

export function inferIssuingAuthorityFromText(
  provinceCode: string | null,
  rawText: string,
): string | null {
  const fromHeader = detectProvinceFromHeader(rawText);
  if (fromHeader) {
    return fromHeader.authority;
  }

  if (provinceCode) {
    const mapped = PROVINCE_BY_CODE.get(provinceCode.toUpperCase());
    if (mapped) {
      return mapped.authority;
    }
    return `Sở Y tế (${provinceCode.toUpperCase()})`;
  }

  return null;
}

export function extractCertInfoFromOcrText(rawText: string): {
  certNumber: string | null;
  provinceCode: string | null;
  issuingAuthority: string | null;
  confidence: 'high' | 'medium' | 'low';
} {
  const cleanedText = rawText.replace(/\r/g, '\n');
  const headerProvince = detectProvinceFromHeader(cleanedText);

  // Pattern 1: Explicit digits + separator + code + CCHN/GPHN
  // Only strip letter-based "Số:" prefix here; glued numeric "5"/"6"/"56" is stripped in fixOcrDigits by length.
  const strictRegex =
    /(?:^|[^\dA-Z])(?:s[oố06]\s*[:.;,\s-]{0,4})?([0-9OoIl]{4,8})\s*[/\\|,.;:\s_-]{1,5}\s*([A-Za-z]{2,6})\s*[-–—_\s]{0,4}\s*(CCHN|GPHN|CCH[NM]|GPH[NM])\b/gi;

  let bestMatch: { digits: string; rawCode: string; suffix: 'CCHN' | 'GPHN' } | null = null;
  let match: RegExpExecArray | null;
  while ((match = strictRegex.exec(cleanedText)) !== null) {
    const digits = fixOcrDigits(match[1]);
    const rawCode = match[2].toUpperCase();
    const suffix = fixOcrSuffix(match[3]);

    if (digits.length >= 4 && digits.length <= 7 && rawCode.length >= 2) {
      bestMatch = { digits, rawCode, suffix };
      break;
    }
  }

  if (bestMatch) {
    const knownFromCode = PROVINCE_BY_CODE.get(bestMatch.rawCode);
    let finalCode = knownFromCode ? knownFromCode.code : bestMatch.rawCode;

    // Cross-validate against bold header:
    // If bold header clearly says a province (e.g. UBND TỈNH BÀ RỊA - VŨNG TÀU -> BRVT),
    // and OCR mangled the small code (e.g. "JSRVR", "BVT", or misread "BRVT" as "BYT"),
    // trust the bold provincial header!
    if (headerProvince && headerProvince.code !== 'BYT') {
      if (!knownFromCode || finalCode === 'BYT') {
        finalCode = headerProvince.code;
      }
    }

    const certNumber = normalizeCertNumber(`${bestMatch.digits}/${finalCode}-${bestMatch.suffix}`);
    return {
      certNumber,
      provinceCode: finalCode,
      issuingAuthority:
        PROVINCE_BY_CODE.get(finalCode)?.authority ??
        headerProvince?.authority ??
        `Sở Y tế (${finalCode})`,
      confidence: 'high',
    };
  }

  // Pattern 2: Fallback looking near "Số:" in header only (never match "Thông tư số 41/2011/TT-BYT")
  const headerOnly = extractHeaderSection(cleanedText);
  const looseRegex =
    /(?:s[oố06]|so|56)\s*[:.;,\s-]{0,6}([0-9OoIl]{4,8})\s*[/\\|,.;:\s-]{1,6}([A-Z]{2,6})\b/gi;
  const looseMatch = looseRegex.exec(headerOnly);
  if (looseMatch) {
    const digits = fixOcrDigits(looseMatch[1]);
    const rawCode = looseMatch[2].toUpperCase();
    if (digits.length >= 4 && digits.length <= 7 && rawCode !== 'TT') {
      const known = PROVINCE_BY_CODE.get(rawCode);
      const finalCode =
        headerProvince && headerProvince.code !== 'BYT' && (!known || known.code === 'BYT')
          ? headerProvince.code
          : (known?.code ?? rawCode);

      const certNumber = normalizeCertNumber(`${digits}/${finalCode}-CCHN`);
      return {
        certNumber,
        provinceCode: finalCode,
        issuingAuthority:
          PROVINCE_BY_CODE.get(finalCode)?.authority ?? headerProvince?.authority ?? null,
        confidence: 'medium',
      };
    }
  }

  return {
    certNumber: null,
    provinceCode: headerProvince?.code ?? null,
    issuingAuthority: headerProvince?.authority ?? null,
    confidence: 'low',
  };
}

@Injectable()
export class CertOcrService {
  private readonly logger = new Logger(CertOcrService.name);

  async extractFromImageDataUrl(imageDataUrl: string): Promise<CertOcrResult> {
    const parsed = IMAGE_DATA_URL_RE.exec(imageDataUrl.trim());
    if (!parsed) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_CERT_IMAGE',
        'Ảnh chứng chỉ phải ở định dạng base64 data URL (JPEG, PNG hoặc WebP)',
      );
    }

    const buffer = Buffer.from(parsed[2].replace(/\s+/g, ''), 'base64');
    if (buffer.length < 1024) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_CERT_IMAGE',
        'Ảnh chứng chỉ quá nhỏ hoặc bị lỗi, vui lòng chọn ảnh rõ nét hơn',
      );
    }

    let width = 0;
    let height = 0;
    try {
      const meta = await sharp(buffer).rotate().metadata();
      width = meta.width || 0;
      height = meta.height || 0;
    } catch {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_CERT_IMAGE',
        'Không thể giải mã tệp ảnh chứng chỉ',
      );
    }

    if (width < 100 || height < 100) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_CERT_IMAGE',
        'Độ phân giải ảnh chứng chỉ quá thấp để quét số CCHN',
      );
    }

    const rotatedBuffer = await sharp(buffer).rotate().toBuffer();
    const cropW = Math.max(100, Math.round(width * 0.72));
    const cropH = Math.max(100, Math.round(height * 0.28));

    // Pass 1: Top-left header green channel (makes red-ink stamped numbers jet black)
    // Pass 2: Top-left header grayscale (keeps thin black "/BRVT - CCHN" crisp)
    // Pass 3: Top-left header blue channel threshold (removes yellow background / dots)
    // Pass 4: Upper half full-width green channel (fallback for wider layouts)
    const candidates: Buffer[] = [
      await sharp(rotatedBuffer)
        .extract({ left: 0, top: 0, width: Math.min(cropW, width), height: Math.min(cropH, height) })
        .extractChannel('green')
        .resize({ width: Math.max(1400, cropW * 2) })
        .normalize()
        .sharpen()
        .toBuffer(),
      await sharp(rotatedBuffer)
        .extract({ left: 0, top: 0, width: Math.min(cropW, width), height: Math.min(cropH, height) })
        .grayscale()
        .resize({ width: Math.max(1400, cropW * 2) })
        .normalize()
        .sharpen()
        .toBuffer(),
      await sharp(rotatedBuffer)
        .extract({ left: 0, top: 0, width: Math.min(cropW, width), height: Math.min(cropH, height) })
        .extractChannel('blue')
        .resize({ width: Math.max(1400, cropW * 2) })
        .normalize()
        .threshold(150)
        .toBuffer(),
      await sharp(rotatedBuffer)
        .extract({ left: 0, top: 0, width, height: Math.min(Math.round(height * 0.45), height) })
        .extractChannel('green')
        .resize({ width: Math.max(1400, width) })
        .normalize()
        .sharpen()
        .toBuffer(),
    ];

    const collectedTexts: string[] = [];
    let worker: Worker | null = null;
    try {
      worker = await createWorker('eng', 1, {
        cachePath: process.cwd(),
        langPath: process.cwd(),
      }).catch(() => createWorker('eng'));

      for (const candidate of candidates) {
        const { data } = await worker.recognize(candidate);
        const text = (data?.text || '').trim();
        if (text) {
          collectedTexts.push(text);
          const extracted = extractCertInfoFromOcrText(text);
          if (extracted.certNumber && extracted.confidence === 'high') {
            return {
              certNumber: extracted.certNumber,
              issuingAuthority: extracted.issuingAuthority,
              rawText: text.slice(0, 600),
              confidence: extracted.confidence,
              warnings: [],
            };
          }
        }
      }
    } catch (error) {
      this.logger.warn(
        `OCR certificate image failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return {
        certNumber: null,
        issuingAuthority: null,
        rawText: '',
        confidence: 'low',
        warnings: [
          'Không thể quét tự động ảnh chứng chỉ, vui lòng chụp rõ hơn hoặc nhập số CCHN thủ công.',
        ],
      };
    } finally {
      if (worker) {
        await worker.terminate().catch(() => undefined);
      }
    }

    const combinedText = collectedTexts.join('\n');
    const fallback = extractCertInfoFromOcrText(combinedText);
    const warnings: string[] = [];
    if (!fallback.certNumber) {
      warnings.push(
        'Không nhận diện được số CCHN từ ảnh. Vui lòng chụp rõ phần góc trên (dòng "Số: .../XXX-CCHN") hoặc kiểm tra/nhập tay.',
      );
    } else if (fallback.confidence === 'medium') {
      warnings.push(
        'Đã trích xuất số CCHN nhưng độ chắc chắn trung bình, vui lòng kiểm tra lại trước khi gửi.',
      );
    }

    return {
      certNumber: fallback.certNumber,
      issuingAuthority: fallback.issuingAuthority,
      rawText: combinedText.slice(0, 600),
      confidence: fallback.confidence,
      warnings,
    };
  }
}
