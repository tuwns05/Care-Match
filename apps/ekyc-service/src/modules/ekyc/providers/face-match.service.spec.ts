import sharp from 'sharp';
import { FaceMatchService, followsTurns } from './face-match.service';

describe('FaceMatchService', () => {
  const service = new FaceMatchService();

  it('returns no-face-detected for blank synthetic images without crashing', async () => {
    const blankBuf = await sharp({
      create: { width: 320, height: 240, channels: 3, background: { r: 210, g: 210, b: 210 } },
    })
      .jpeg()
      .toBuffer();
    const blankUrl = `data:image/jpeg;base64,${blankBuf.toString('base64')}`;

    expect(await service.verifySession(blankUrl, [blankUrl, blankUrl, blankUrl], 'left')).toBe(
      'retry',
    );
    const res = await service.compareFaces(blankUrl, blankUrl);
    expect(res.frontFaceDetected).toBe(false);
    expect(res.selfieFaceDetected).toBe(false);
    expect(res.outcome).toBe('NEEDS_REVIEW');
    expect(res.similarityScore).toBe(0);
  }, 20000);

  it('checks both head turns against the requested order', () => {
    expect(followsTurns([0, 0.24, -0.2], 'left')).toBe(true);
    expect(followsTurns([0, 0.24, -0.2], 'right')).toBe(false);
    expect(followsTurns([0, -0.2, 0.21], 'right')).toBe(true);
    expect(followsTurns([0, 0, 0], 'left')).toBe(false);
  });
  it('classifies euclidean face distances accurately into MATCH, NEEDS_REVIEW, and MISMATCH', () => {
    const samePerson = service.classifyDistance(0.36);
    expect(samePerson.outcome).toBe('MATCH');
    expect(samePerson.similarityScore).toBeGreaterThanOrEqual(0.7);

    const borderline = service.classifyDistance(0.46);
    expect(borderline.outcome).toBe('NEEDS_REVIEW');

    const differentPerson = service.classifyDistance(0.5086);
    expect(differentPerson.outcome).toBe('MISMATCH');
    expect(differentPerson.similarityScore).toBeLessThan(0.6);
  });
});
