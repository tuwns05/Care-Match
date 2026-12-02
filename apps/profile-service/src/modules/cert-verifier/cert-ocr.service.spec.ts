import { extractCertInfoFromOcrText } from './cert-ocr.service';

describe('cert-ocr.service - extractCertInfoFromOcrText', () => {
  it('extracts HNO-CCHN even when OCR replaces slash with comma or dots', () => {
    const ocr1 = `
      UBND TP HA NOI
      SOY TE
      6.004115, HNO - CCHN
      CHUNG CHI HANH NGHE
    `;
    const r1 = extractCertInfoFromOcrText(ocr1);
    expect(r1.certNumber).toBe('004115/HNO-CCHN');
    expect(r1.issuingAuthority).toBe('Sở Y tế TP. Hà Nội');
    expect(r1.confidence).toBe('high');

    const ocr2 = `s6..004115 HNO - CCHN`;
    const r2 = extractCertInfoFromOcrText(ocr2);
    expect(r2.certNumber).toBe('004115/HNO-CCHN');
  });

  it('extracts HCM-CCHN and BYT-CCHN and GPHN formats', () => {
    const hcm = extractCertInfoFromOcrText('Số: 000001 / HCM - CCHN');
    expect(hcm.certNumber).toBe('000001/HCM-CCHN');
    expect(hcm.issuingAuthority).toBe('Sở Y tế TP. Hồ Chí Minh');

    const byt = extractCertInfoFromOcrText('Số: 0016209/BYT-CCHN');
    expect(byt.certNumber).toBe('0016209/BYT-CCHN');
    expect(byt.issuingAuthority).toBe('Bộ Y tế');

    const gphn = extractCertInfoFromOcrText('Số: 123456/BYT-GPHN');
    expect(gphn.certNumber).toBe('123456/BYT-GPHN');
    expect(gphn.issuingAuthority).toBe('Bộ Y tế');
  });

  it('corrects glued "Số:" digits and mangled BRVT/BYT code using bold provincial header', () => {
    const ocrBrvtMangled = `
      UBND TiNH BA RIA- VONG TAU CONG HOA XA HOI CHU
      SOYTE Pic lap - Tu do - |
      56001529 jsrvr - CCHN
      CHUNG CHI HANH NGHE
    `;
    const r1 = extractCertInfoFromOcrText(ocrBrvtMangled);
    expect(r1.certNumber).toBe('001529/BRVT-CCHN');
    expect(r1.issuingAuthority).toBe('Sở Y tế tỉnh Bà Rịa - Vũng Tàu');
    expect(r1.confidence).toBe('high');

    const ocrBrvtReadAsByt = `
      UBND TINH BA RIA - VUNG TAU
      SO Y TE
      Số: 001529 / BYT - CCHN
      CHUNG CHI HANH NGHE
    `;
    const r2 = extractCertInfoFromOcrText(ocrBrvtReadAsByt);
    expect(r2.certNumber).toBe('001529/BRVT-CCHN');
    expect(r2.issuingAuthority).toBe('Sở Y tế tỉnh Bà Rịa - Vũng Tàu');

    const ocrBrvt500 = `
      UBND TiNH BA RIA - VONG TAU
      SOYTE
      5001529 ryt - CCHN
      CHUNG CHI HANH NGHE
    `;
    const r3 = extractCertInfoFromOcrText(ocrBrvt500);
    expect(r3.certNumber).toBe('001529/BRVT-CCHN');
    expect(r3.issuingAuthority).toBe('Sở Y tế tỉnh Bà Rịa - Vũng Tàu');
  });

  it('returns null certNumber with low confidence when no CCHN exists', () => {
    const none = extractCertInfoFromOcrText('Random blurry text without certificate code');
    expect(none.certNumber).toBeNull();
    expect(none.confidence).toBe('low');
  });
});
