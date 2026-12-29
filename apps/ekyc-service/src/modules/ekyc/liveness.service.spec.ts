import { LivenessService } from './liveness.service';
import { FaceMatchService } from './providers/face-match.service';

function fixture() {
  const values = new Map<string, string>();
  const redis = {
    incr: async () => 1,
    expire: jest.fn(),
    disconnect: jest.fn(),
    get: async (k: string) => values.get(k),
    getdel: async (k: string) => {
      const value = values.get(k);
      values.delete(k);
      return value;
    },
    exists: async (k: string) => values.has(k),
    eval: async (_: string, n: number, k: string, raw: string) =>
      values.get(k) === raw && values.delete(k),
    del: async (k: string) => values.delete(k),
    set: async (k: string, v: string, _: string, ttl: number, nx: string) => {
      if (nx && values.has(k)) return null;
      values.set(k, v);
      return 'OK';
    },
  };
  const faces = { assess: jest.fn().mockResolvedValue({ result: 'match', score: 0.94 }) };
  const service = new LivenessService(faces as unknown as FaceMatchService);
  service.onModuleDestroy();
  Object.assign(service, { store: redis });
  const frames = ['a', 'b', 'c'].map(
    (v) => 'data:image/jpeg;base64,' + Buffer.from(v).toString('base64'),
  );
  return { service, faces, frames };
}
describe('enrollment liveness', () => {
  it('binds both the one-use challenge and proof to the account', async () => {
    const { service, frames } = fixture();
    const challenge = await service.challenge('a');
    expect(challenge.first).toBe('passive');
    await expect(service.scan('b', { ...challenge, frames })).rejects.toThrow();
    const { proof } = await service.scan('a', { ...challenge, frames });
    await expect(service.scan('a', { ...challenge, frames })).rejects.toThrow();
    await expect(service.consume('b', proof, frames[0])).rejects.toThrow();
    expect(await service.consume('a', proof, frames[0])).toEqual({
      score: 0.94,
      challenges: ['passive'],
    });
    await expect(service.consume('a', proof, frames[0])).rejects.toThrow();
  });
  it('does not allow a new selfie or repeated frames', async () => {
    const { service, frames } = fixture();
    const { proof } = await service.scan('a', { ...(await service.challenge('a')), frames });
    await expect(service.consume('a', proof, frames[1])).rejects.toThrow();
    await expect(
      service.scan('a', { ...(await service.challenge('a')), frames }),
    ).rejects.toThrow();
  });
  it('requires an advanced challenge after a suspicious scan', async () => {
    const { service, frames, faces } = fixture();
    faces.assess.mockResolvedValueOnce({ result: 'step-up', score: 0.51 });
    await expect(
      service.scan('a', { ...(await service.challenge('a')), frames }),
    ).rejects.toThrow();
    expect(['left', 'right']).toContain((await service.challenge('a')).first);
  });
  it('does not issue a proof during a PAD failure', async () => {
    const { service, frames, faces } = fixture();
    faces.assess.mockRejectedValueOnce(new Error('offline'));
    await expect(service.scan('a', { ...(await service.challenge('a')), frames })).rejects.toThrow(
      /chưa sẵn sàng/,
    );
  });
});
