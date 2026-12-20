import { Injectable } from '@nestjs/common';

/**
 * Default Vietnamese and English emergency phrases that require immediate 115 care
 * instead of scheduling a routine home-care visit.
 */
const DEFAULT_CRITICAL_KEYWORDS: readonly string[] = [
  'dot quy',
  'tai bien cap',
  'dau nguc du doi',
  'dau that nguc',
  'nhoi mau co tim',
  'kho tho nang',
  'ngung tho',
  'khong tho duoc',
  'bat tinh',
  'ngat xiu',
  'hon me',
  'co giat',
  'chay mau o at',
  'xuat huyet nang',
  'non ra mau',
  'tim ngung dap',
  'soc phan ve',
  'tu tu',
  'cardiac arrest',
  'stroke',
  'anaphylaxis',
];

/** Normalizes Vietnamese text (lowercase, stripped diacritics) for accent-insensitive matching. */
function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

@Injectable()
export class CriticalKeywordsChecker {
  private readonly keywords: readonly string[];

  constructor() {
    const extraRaw = process.env.CRITICAL_KEYWORDS || '';
    const extraKeywords = extraRaw
      .split(',')
      .map((item) => normalizeText(item))
      .filter(Boolean);

    this.keywords = Array.from(new Set([...DEFAULT_CRITICAL_KEYWORDS, ...extraKeywords]));
  }

  /**
   * Returns true if the free-text symptom description contains an emergency keyword.
   * Pure and side-effect free: never logs or persists input text (medical privacy).
   */
  containsCriticalKeyword(text: string): boolean {
    if (!text) {
      return false;
    }
    const normalized = normalizeText(text);
    return this.keywords.some((keyword) => normalized.includes(keyword));
  }
}
