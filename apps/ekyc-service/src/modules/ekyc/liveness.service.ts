import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { AppException } from '@app/common';
import Redis from 'ioredis';
import { randomUUID, randomInt, createHash } from 'node:crypto';
import { EnrollmentScan } from './dto/ekyc.dto';
import { FaceMatchService, ScanMode } from './providers/face-match.service';

const expired = () =>
  new AppException(
    409,
    'SCAN_EXPIRED',
    'Lượt xác minh hết hạn hoặc đã sử dụng. Vui lòng quét lại.',
  );
const digest = (image: string) =>
  createHash('sha256')
    .update(Buffer.from(image.split(',')[1] ?? '', 'base64'))
    .digest('hex');
@Injectable()
export class LivenessService implements OnModuleDestroy {
  private store = new Redis(process.env.REDIS_URL || 'redis://127.0.0.1:6379', {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
  });
  constructor(private faces: FaceMatchService) {}
  onModuleDestroy() {
    this.store.disconnect();
  }
  async challenge(user: string) {
    const base = 'enroll:' + user;
    const count = await this.store.incr(base + ':count');
    if (count === 1) await this.store.expire(base + ':count', 60);
    if (count > 8)
      throw new AppException(429, 'SCAN_LIMIT', 'Vui lòng chờ một phút trước khi quét lại.');
    const first: ScanMode = (await this.store.exists(base + ':advanced'))
      ? randomInt(2)
        ? 'left'
        : 'right'
      : 'passive';
    const challenge = randomUUID();
    await this.store.set(base + ':challenge', JSON.stringify({ challenge, first }), 'EX', 120);
    return { challenge, first };
  }
  async scan(user: string, dto: EnrollmentScan) {
    const base = 'enroll:' + user;
    const key = base + ':challenge';
    const raw = await this.store.get(key);
    if (
      !raw ||
      JSON.parse(raw).challenge !== dto.challenge ||
      !(await this.store.eval(
        "if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end",
        1,
        key,
        raw,
      ))
    )
      throw expired();
    const { first } = JSON.parse(raw) as { first: ScanMode };
    const hashes = dto.frames.map(digest);
    for (const hash of hashes) {
      if (!(await this.store.set(base + ':frame:' + hash, '1', 'EX', 86400, 'NX'))) throw expired();
    }
    const verdict = await this.faces.assess(dto.frames[0], dto.frames, first).catch(() => null);
    if (!verdict || verdict.result === 'unavailable')
      throw new AppException(
        503,
        'PAD_UNAVAILABLE',
        'Dịch vụ kiểm tra người thật chưa sẵn sàng. Vui lòng thử lại.',
      );
    if (verdict.result !== 'match') {
      if (verdict.result !== 'retry') await this.store.set(base + ':advanced', '1', 'EX', 900);
      throw new AppException(
        409,
        'SCAN_RETRY',
        verdict.result === 'retry'
          ? 'Cần đúng một khuôn mặt rõ nét. Hãy quét lại.'
          : 'Cần xác minh nâng cao. Quét lại và làm theo hướng dẫn.',
      );
    }
    const proof = randomUUID();
    await this.store.set(
      base + ':proof',
      JSON.stringify({ proof, score: verdict.score, first, hash: hashes[0] }),
      'EX',
      600,
    );
    await this.store.del(base + ':advanced');
    return { proof };
  }
  async consume(user: string, proof: string, selfie: string) {
    const raw = await this.store.getdel('enroll:' + user + ':proof');
    if (!raw) throw expired();
    const data = JSON.parse(raw);
    if (proof !== data.proof || digest(selfie) !== data.hash) throw expired();
    return {
      score: Number(data.score),
      challenges:
        data.first === 'passive'
          ? ['passive']
          : ['passive', 'turn_' + data.first, 'turn_' + (data.first === 'left' ? 'right' : 'left')],
    };
  }
}
