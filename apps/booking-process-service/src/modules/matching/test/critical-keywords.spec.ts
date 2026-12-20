import { CriticalKeywordsChecker } from '../safety/critical-keywords';

describe('CriticalKeywordsChecker', () => {
  const checker = new CriticalKeywordsChecker();

  it('detects accented and unaccented Vietnamese emergency phrases', () => {
    expect(checker.containsCriticalKeyword('Bệnh nhân đau ngực dữ dội và khó thở nặng')).toBe(true);
    expect(checker.containsCriticalKeyword('co dau hieu dot quy, bat tinh')).toBe(true);
    expect(checker.containsCriticalKeyword('Chảy máu ồ ạt sau chấn thương')).toBe(true);
    expect(checker.containsCriticalKeyword('Suspected acute stroke at home')).toBe(true);
  });

  it('allows routine non-critical home-care descriptions', () => {
    expect(checker.containsCriticalKeyword('Đau khớp gối nhẹ, cần tập vật lý trị liệu')).toBe(
      false,
    );
    expect(checker.containsCriticalKeyword('Hỗ trợ tắm gội, đo huyết áp định kỳ cho cụ già')).toBe(
      false,
    );
    expect(checker.containsCriticalKeyword('')).toBe(false);
  });
});
