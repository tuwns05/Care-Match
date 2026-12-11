import { CertMatchedData, Specialty } from '@app/contracts';

const HTML_ENTITY_MAP: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&#x27;': "'",
};

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&(?:nbsp|amp|lt|gt|quot|#39|#x27);/gi, (match) => {
      return HTML_ENTITY_MAP[match.toLowerCase()] ?? match;
    })
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)));
}

export function stripHtmlTags(input: string): string {
  return decodeHtmlEntities(input.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeCertNumber(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/\s*([/-])\s*/g, '$1')
    .replace(/\s+/g, ' ');
}

export function normalizeVietnameseName(raw: string): string {
  return raw
    .replace(/\([^)]*\)/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function namesMatch(expectedName: string | null | undefined, portalName: string | null | undefined): boolean {
  if (!expectedName || !portalName) {
    return false;
  }
  const normalizedExpected = normalizeVietnameseName(expectedName);
  const normalizedPortal = normalizeVietnameseName(portalName);
  if (!normalizedExpected || !normalizedPortal) {
    return false;
  }
  return normalizedExpected === normalizedPortal;
}

export function hasSpecialtyWarning(
  major: Specialty,
  professionalTitle: string | null | undefined,
  practiceScope: string | null | undefined,
): boolean {
  const combined = normalizeVietnameseName(`${professionalTitle || ''} ${practiceScope || ''}`);
  if (!combined) {
    return false;
  }

  switch (major) {
    case Specialty.DOCTOR:
      return !/(bac si|bac sy|y si|y sy|luong y)/.test(combined);
    case Specialty.NURSE:
      return !/(dieu duong|ho sinh|y ta|bac si|bac sy|y si|y sy)/.test(combined);
    case Specialty.THERAPIST:
      return !/(vat ly tri lieu|phuc hoi chuc nang|ky thuat y|ky thuat vien|dieu duong|bac si|bac sy)/.test(
        combined,
      );
    case Specialty.CAREGIVER:
      return false;
    default:
      return false;
  }
}

export function parseMedinetHtml(html: string): CertMatchedData[] {
  const results: CertMatchedData[] = [];
  const cardRegex =
    /<div class="card hospital-card coso coso-hanhnghey"([^>]*)>([\s\S]*?)<\/div>\s*<\/div>/gi;

  let match: RegExpExecArray | null;
  while ((match = cardRegex.exec(html)) !== null) {
    const attrs = match[1] || '';
    const cardBody = match[2] || '';

    const detailIdMatch = attrs.match(/data-class=["']?([a-zA-Z0-9-]+)["']?/i);
    const detailId = detailIdMatch ? detailIdMatch[1] : null;

    const titleMatch = cardBody.match(/<h5[^>]*>([\s\S]*?)<\/h5>/i);
    if (!titleMatch) {
      continue;
    }

    const titleInner = titleMatch[1];
    const spanMatch = titleInner.match(/<span[^>]*>([\s\S]*?)<\/span>/i);
    const namePart = titleInner.replace(/<span[^>]*>[\s\S]*?<\/span>/gi, '');
    const fullName = stripHtmlTags(namePart);

    const spanText = spanMatch ? stripHtmlTags(spanMatch[1]) : '';
    const certAndDateMatch = spanText.match(/^(.+?)\s*-\s*\[([^\]]+)\]\s*$/);
    const certNumber = certAndDateMatch ? certAndDateMatch[1].trim() : spanText.trim();
    const issueDate = certAndDateMatch ? certAndDateMatch[2].trim() : null;

    if (!certNumber) {
      continue;
    }

    const paragraphs = [...cardBody.matchAll(/<p[^>]*class="card-text[^"]*"[^>]*>([\s\S]*?)<\/p>/gi)];

    let professionalTitle: string | null = null;
    let practiceScope: string | null = null;
    let issuingAuthority: string | null = null;
    let practiceStatus: string | null = null;

    for (const p of paragraphs) {
      const inner = p[1] || '';
      const text = stripHtmlTags(inner);
      if (!text) continue;

      if (/fa-graduation-cap/i.test(inner)) {
        professionalTitle = text;
      } else if (/fa-stethoscope/i.test(inner)) {
        practiceScope = text;
      } else if (/fa-place-of-worship/i.test(inner)) {
        issuingAuthority = text;
      } else if (/fa-info-circle/i.test(inner)) {
        practiceStatus = text;
      }
    }

    results.push({
      fullName,
      certNumber,
      issueDate,
      professionalTitle,
      practiceScope,
      issuingAuthority,
      practiceStatus,
      detailId,
    });
  }

  return results;
}

export function findExactCertMatch(
  records: CertMatchedData[],
  normalizedCertNumber: string,
): CertMatchedData | null {
  const target = normalizeCertNumber(normalizedCertNumber);
  return records.find((item) => normalizeCertNumber(item.certNumber) === target) ?? null;
}
