import * as QRCode from 'qrcode';
import sharp from 'sharp';
import { CccdOcrService } from './cccd-ocr.service';

describe('CccdOcrService parsing and QR crop detection', () => {
  const service = new CccdOcrService();

  it('ignores punctuation garbage like ": !" after Full name and picks the real name on the next line', () => {
    const sampleText = [
      'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM',
      'Số / No.: 079099001122',
      'Họ và tên / Full name: : !',
      'NGUYỄN MINH AN',
      'Ngày sinh / Date of birth: 15/04/1999',
      'Giới tính / Sex: Nam   Quốc tịch / Nationality: Việt Nam',
      'Quê quán / Place of origin: Quận 3, TP. Hồ Chí Minh',
      'en NOI thUOMG tri Place of residence: KP. Tân Lập',
      'Phường Đông Hòa, TP. Dĩ An, Bình Dương',
      'Có giá trị đến / Date of expiry: 15/04/2029',
    ].join('\n');

    const parsed = service.parseFrontOcrText(sampleText);
    expect(parsed.idNumber).toBe('079099001122');
    expect(parsed.fullName).toBe('NGUYỄN MINH AN');
    expect(parsed.dateOfBirth).toBe('1999-04-15');
    expect(parsed.address).toBe('KP. Tân Lập, Phường Đông Hòa, TP. Dĩ An, Bình Dương');
  });

  it('strips noisy prefix before Place of residence / Noi thuong tru even when colon is missing or OCR mangled diacritics', () => {
    const sampleText = [
      'Họ và tên / Full name',
      'TRẦN THỊ BÌNH',
      'Ngày sinh / Date of birth 15/03/1998',
      'Nơi thường trú / Place of residence 123 Lê Lợi, Quận 1',
      'TP. Hồ Chí Minh',
    ].join('\n');

    const parsed = service.parseFrontOcrText(sampleText);
    expect(parsed.fullName).toBe('TRẦN THỊ BÌNH');
    expect(parsed.dateOfBirth).toBe('1998-03-15');
    expect(parsed.address).toBe('123 Lê Lợi, Quận 1, TP. Hồ Chí Minh');
  });

  it('strips portrait-edge noise like leading single char on name and stray digits/garbage on address', () => {
    const sampleText = [
      'Số / No.: 079099001133',
      'Họ và tên / Full name:',
      'H PHẠM HOÀNG NAM',
      'Ngày sinh / Date of birth: 20/07/2001',
      'vs Nơi thường trú / Place of residence: KP. Bình An',
      'SLL; 02892990 Phường Tân Phong, Quận 7, TP. Hồ Chí Minh',
      '08. Tet NNT ce',
    ].join('\n');

    const parsed = service.parseFrontOcrText(sampleText);
    expect(parsed.idNumber).toBe('079099001133');
    expect(parsed.fullName).toBe('PHẠM HOÀNG NAM');
    expect(parsed.dateOfBirth).toBe('2001-07-20');
    expect(parsed.address).toBe('KP. Bình An, Phường Tân Phong, Quận 7, TP. Hồ Chí Minh');
  });

  it('decodes small QR code placed in the top-right corner of a landscape CCCD card image', async () => {
    const qrPayload =
      '079099001122|025111222|NGUYỄN MINH AN|15041999|Nam|KP. Tân Lập, Đông Hòa, Dĩ An, Bình Dương|10052022';
    const qrBuf = await QRCode.toBuffer(qrPayload, { width: 150, margin: 1 });
    const cardBuf = await sharp({
      create: {
        width: 1024,
        height: 640,
        channels: 3,
        background: { r: 235, g: 242, b: 240 },
      },
    })
      .composite([{ input: qrBuf, left: 830, top: 32 }])
      .jpeg({ quality: 85 })
      .toBuffer();

    const frontDataUrl = `data:image/jpeg;base64,${cardBuf.toString('base64')}`;
    const backBuf = await sharp({
      create: { width: 640, height: 400, channels: 3, background: { r: 230, g: 230, b: 230 } },
    })
      .jpeg()
      .toBuffer();
    const backDataUrl = `data:image/jpeg;base64,${backBuf.toString('base64')}`;

    const result = await service.extract(frontDataUrl, backDataUrl);
    expect(result.idNumber).toBe('079099001122');
    expect(result.fullName).toBe('NGUYỄN MINH AN');
    expect(result.dateOfBirth).toBe('1999-04-15');
    expect(result.address).toBe('KP. Tân Lập, Đông Hòa, Dĩ An, Bình Dương');
    expect(result.issueDate).toBe('2022-05-10');
  }, 20000);

  it('decodes blurred low-contrast dense Vietnamese CCCD QR with zxing-wasm', async () => {
    const qrPayload =
      '079099001133|025333444|Phạm Hoàng Nam|20072001|Nam|Khu phố Bình An, Tân Phong, Quận 7, TP. Hồ Chí Minh|18092022';
    const qrBuf = await QRCode.toBuffer(qrPayload, { width: 130, margin: 1 });
    const cardBuf = await sharp({
      create: {
        width: 1800,
        height: 1120,
        channels: 3,
        background: { r: 215, g: 225, b: 220 },
      },
    })
      .composite([{ input: qrBuf, left: 1500, top: 80 }])
      .blur(0.8)
      .jpeg({ quality: 80 })
      .toBuffer();

    const frontDataUrl = `data:image/jpeg;base64,${cardBuf.toString('base64')}`;
    const backBuf = await sharp({
      create: { width: 640, height: 400, channels: 3, background: { r: 230, g: 230, b: 230 } },
    })
      .jpeg()
      .toBuffer();
    const backDataUrl = `data:image/jpeg;base64,${backBuf.toString('base64')}`;

    const result = await service.extract(frontDataUrl, backDataUrl);
    expect(result.idNumber).toBe('079099001133');
    expect(result.fullName).toBe('Phạm Hoàng Nam');
    expect(result.dateOfBirth).toBe('2001-07-20');
    expect(result.address).toBe('Khu phố Bình An, Tân Phong, Quận 7, TP. Hồ Chí Minh');
    expect(result.issueDate).toBe('2022-09-18');
  }, 20000);

  it('parses Vietnamese back-card issue date in "Ngày DD tháng MM năm YYYY" format', () => {
    const backText = [
      'Ngày 10 tháng 05 năm 2022',
      'CỤC TRƯỞNG CỤC CẢNH SÁT QUẢN LÝ HÀNH CHÍNH VỀ TRẬT TỰ XÃ HỘI',
    ].join('\n');
    const parsed = service.parseBackOcrText(backText);
    expect(parsed.issueDate).toBe('2022-05-10');
    expect(parsed.issuePlace).toContain('Cảnh sát');
  });
});
