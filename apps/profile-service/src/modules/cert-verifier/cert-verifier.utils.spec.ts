import { Specialty } from '@app/contracts';
import {
  findExactCertMatch,
  hasSpecialtyWarning,
  namesMatch,
  normalizeCertNumber,
  normalizeVietnameseName,
  parseMedinetHtml,
} from './cert-verifier.utils';

describe('cert-verifier.utils', () => {
  it('normalizes certificate numbers consistently', () => {
    expect(normalizeCertNumber('  000001 / hcm-cchn ')).toBe('000001/HCM-CCHN');
    expect(normalizeCertNumber('0016209 / BYT - CCHN')).toBe('0016209/BYT-CCHN');
  });

  it('normalizes Vietnamese names with diacritics, Đ/đ, and parenthetical notes', () => {
    expect(normalizeVietnameseName('  PHẠM THỊ BÌNH MINH  ')).toBe('pham thi binh minh');
    expect(normalizeVietnameseName('Đặng Quốc Đạt')).toBe('dang quoc dat');
    expect(normalizeVietnameseName('TRẦN THỊ LAN (A)')).toBe('tran thi lan');
  });

  it('matches Vietnamese names accurately regardless of diacritics or casing', () => {
    expect(namesMatch('Phạm Thị Bình Minh', 'PHẠM THỊ BÌNH MINH')).toBe(true);
    expect(namesMatch('Pham Thi Binh Minh', 'PHẠM THỊ BÌNH MINH')).toBe(true);
    expect(namesMatch('Trần Thị Lan', 'TRẦN THỊ LAN (A)')).toBe(true);
    expect(namesMatch('Nguyễn Văn An', 'PHẠM THỊ BÌNH MINH')).toBe(false);
    expect(namesMatch(null, 'PHẠM THỊ BÌNH MINH')).toBe(false);
  });

  it('flags specialty mismatch when portal title contradicts declared major', () => {
    expect(hasSpecialtyWarning(Specialty.DOCTOR, 'Bác sĩ', 'Chuyên khoa Nhi')).toBe(false);
    expect(hasSpecialtyWarning(Specialty.DOCTOR, 'Điều dưỡng', 'Điều dưỡng đa khoa')).toBe(true);
    expect(hasSpecialtyWarning(Specialty.NURSE, 'Điều dưỡng', 'Chăm sóc người bệnh')).toBe(false);
    expect(hasSpecialtyWarning(Specialty.THERAPIST, 'Kỹ thuật y', 'Phục hồi chức năng')).toBe(
      false,
    );
  });

  it('parses real Medinet HTML cards and enforces exact cert number match', () => {
    const sampleHtml = `
      <div class="row">
        <div class="col-md-6 mb-4"><div class="card hospital-card coso coso-hanhnghey" data-class=11926c48-47f5-4c0e-a2e9-466bf616438d><div class="card-body"><h5 class="card-title card-title-custom"><i class="fas fa-user-tie logo-list" style="font-size: 40px"></i>PHẠM THỊ BÌNH MINH<br /><span>000001/HCM-CCHN&nbsp;-&nbsp;[27/03/2012]</span></h5><p class="card-text"><i class="fa fa-graduation-cap me-1"></i>Bác sĩ</p><p class="card-text"><i class="fas fa-stethoscope me-1"></i>Khám bệnh, chữa bệnh chuyên khoa Nhi.</p><p class="card-text"><i class="fas fa-place-of-worship me-1"></i>Sở Y tế TP. Hồ Chí Minh</p><p class="card-text text-primary"><i class="fa fa-info-circle me-1"></i><span class="font-weight-bold">Hoạt động</span></p></div></div></div>
      </div>
    `;

    const records = parseMedinetHtml(sampleHtml);
    expect(records).toHaveLength(1);
    expect(records[0]).toEqual({
      fullName: 'PHẠM THỊ BÌNH MINH',
      certNumber: '000001/HCM-CCHN',
      issueDate: '27/03/2012',
      professionalTitle: 'Bác sĩ',
      practiceScope: 'Khám bệnh, chữa bệnh chuyên khoa Nhi.',
      issuingAuthority: 'Sở Y tế TP. Hồ Chí Minh',
      practiceStatus: 'Hoạt động',
      detailId: '11926c48-47f5-4c0e-a2e9-466bf616438d',
    });

    expect(findExactCertMatch(records, '000001/HCM-CCHN')).toBeTruthy();
    expect(findExactCertMatch(records, '000001')).toBeNull();
  });

  it('returns empty list when Medinet HTML has 0 results', () => {
    const emptyHtml = `<div class="row"></div>`;
    expect(parseMedinetHtml(emptyHtml)).toEqual([]);
  });
});
