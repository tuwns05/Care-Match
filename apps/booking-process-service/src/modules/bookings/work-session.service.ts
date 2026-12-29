import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { AppException } from '@app/common';
import { InternalHttpClient } from '@app/http-client';
import { CaregiverStatus } from '@app/contracts';
import { DataSource, EntityManager } from 'typeorm';
import { randomUUID, randomInt, createHash } from 'node:crypto';
import { ProfileClient } from '../../clients/profile.client';
import {
  IsUUID,
  IsBoolean,
  IsArray,
  ArrayMaxSize,
  ArrayMinSize,
  MaxLength,
  Matches,
  IsString,
  IsIn,
} from 'class-validator';
import { ArrivalDto } from './dto/bookings.dto';

export class VerifySession extends ArrivalDto {
  @IsUUID() challenge: string;
  @IsArray()
  @ArrayMinSize(3)
  @ArrayMaxSize(3)
  @IsString({ each: true })
  @MaxLength(220000, { each: true })
  @Matches(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/, { each: true })
  frames: string[];
}
export class SessionKey {
  @IsUUID() session: string;
}
export class Ping extends ArrivalDto {
  @IsUUID() session: string;
}
export class Control extends SessionKey {
  @IsIn(['pause', 'resume', 'stop']) action: 'pause' | 'resume' | 'stop';
}
export class Mode {
  @IsBoolean() auto: boolean;
}
const min = 60000;
export interface WorkRow {
  caregiver_id: string;
  session_id: string | null;
  verified_at: Date | null;
  last_seen: Date | null;
  paused_at: Date | null;
  failures: number;
  locked_until: Date | null;
  missed: number;
  auto: boolean;
  challenge: string | null;
  issued_at: Date | null;
  first_turn: string;
}
export function state(r: WorkRow, now = Date.now()) {
  if (r.failures >= 6) return 'REVIEW';
  if (r.locked_until && +r.locked_until > now) return 'LOCKED';
  if (
    !r.session_id ||
    !r.last_seen ||
    !r.verified_at ||
    now - +r.last_seen >= 5 * min ||
    now - +r.verified_at >= 720 * min ||
    (r.paused_at && now - +r.paused_at >= 15 * min)
  )
    return 'OFFLINE';
  if (r.paused_at) return 'PAUSED';
  return now - +r.last_seen >= min ? 'STALE' : 'AVAILABLE';
}
const conflict = (msg: string) => new AppException(409, 'WORK_SESSION', msg);
const expired = 'session_id=NULL,lat=NULL,lon=NULL,last_seen=NULL,paused_at=NULL,missed=0';
const clear = expired + ',challenge=NULL';
@Injectable()
export class WorkSessionService implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private log = new Logger(WorkSessionService.name);
  constructor(
    private db: DataSource,
    private http: InternalHttpClient,
    private profile: ProfileClient,
  ) {}
  onModuleInit() {
    this.timer = setInterval(
      () => void this.cleanup().catch(() => this.log.warn('Không thể dọn phiên hết hạn')),
      30000,
    );
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  async cleanup() {
    await this.db.query(`UPDATE work_sessions SET ${expired} WHERE session_id IS NOT NULL AND
 (last_seen<=now()-interval '5 minutes' OR verified_at<=now()-interval '12 hours' OR paused_at<=now()-interval '15 minutes')`);
    await this.db.query("DELETE FROM work_frame_checks WHERE created_at<now()-interval '12 hours'");
  }
  private async locked<T>(id: string, fn: (r: WorkRow, m: EntityManager) => Promise<T>) {
    return this.db.transaction(async (m) => {
      await m.query('INSERT INTO work_sessions(caregiver_id) VALUES($1) ON CONFLICT DO NOTHING', [
        id,
      ]);
      const [r] = await m.query('SELECT * FROM work_sessions WHERE caregiver_id=$1 FOR UPDATE', [
        id,
      ]);
      return fn(r, m);
    });
  }
  async view(id: string) {
    const [row] = await this.db.query('SELECT * FROM work_sessions WHERE caregiver_id=$1', [id]);
    return {
      status: row ? state(row) : 'OFFLINE',
      auto: row?.auto ?? false,
      missed: row?.missed ?? 0,
      lockedUntil: row?.locked_until ?? null,
      expiresAt: row?.verified_at ? +row.verified_at + 720 * min : null,
    };
  }
  async mode(id: string, auto: boolean) {
    await this.db.query(
      'INSERT INTO work_sessions(caregiver_id,auto) VALUES($1,$2) ON CONFLICT(caregiver_id) DO UPDATE SET auto=excluded.auto',
      [id, auto],
    );
    return this.view(id);
  }
  async challenge(id: string) {
    return this.locked(id, async (r, m) => {
      if (['LOCKED', 'REVIEW'].includes(state(r)))
        throw conflict('Tạm khóa xác minh. Vui lòng kiểm tra trạng thái.');
      const challenge = randomUUID(),
        first =
          r.first_turn && r.first_turn !== 'passive'
            ? randomInt(2)
              ? 'left'
              : 'right'
            : 'passive';
      await m.query(
        'UPDATE work_sessions SET challenge=$2,first_turn=$3,issued_at=clock_timestamp() WHERE caregiver_id=$1',
        [id, challenge, first],
      );
      return { challenge, first };
    });
  }
  async verify(id: string, dto: VerifySession) {
    const result = await this.locked(id, async (r, m) => {
      if (
        r.challenge !== dto.challenge ||
        !r.issued_at ||
        Date.now() - +r.issued_at >= 2 * min ||
        ['REVIEW', 'LOCKED'].includes(state(r))
      )
        throw conflict('Lượt quét hết hạn. Hãy quét lại.');
      await m.query('UPDATE work_sessions SET challenge=NULL WHERE caregiver_id=$1', [id]);
      const hashes = dto.frames.map((frame) =>
        createHash('sha256')
          .update(Buffer.from(frame.split(',')[1], 'base64'))
          .digest('hex'),
      );
      const fresh = await m.query(
        'INSERT INTO work_frame_checks(caregiver_id,digest) SELECT $1,unnest($2::text[]) ON CONFLICT DO NOTHING RETURNING digest',
        [id, hashes],
      );
      if (fresh.length !== 3)
        return { error: 'Ảnh trùng hoặc đã sử dụng. Vui lòng quét trực tiếp.' };
      const base = process.env.EKYC_SERVICE_URL || 'http://127.0.0.1:3009';
      const check = await this.http
        .request<{ result: string }>({
          method: 'POST',
          url: base + '/internal/ekyc/users/' + id + '/session',
          data: { frames: dto.frames, first: r.first_turn },
          timeoutMs: 20000,
          retries: 0,
        })
        .catch(() => ({ result: 'retry' }));
      if (check.result === 'step-up' || check.result === 'mismatch') {
        await m.query("UPDATE work_sessions SET first_turn='advanced' WHERE caregiver_id=$1", [id]);
        if (check.result === 'step-up')
          return { error: 'Cần xác minh nâng cao. Quét lại và làm theo hướng dẫn.' };
      }
      if (check.result === 'unavailable')
        return { error: 'Dịch vụ kiểm tra người thật tạm gián đoạn. Vui lòng thử lại.' };
      if (check.result === 'mismatch') {
        const failures = r.failures + 1;
        await m.query(
          `UPDATE work_sessions SET failures=$2,locked_until=CASE WHEN $2::int=3 THEN now()+interval '5 minutes' END,${clear} WHERE caregiver_id=$1`,
          [id, failures],
        );
        return {
          error:
            failures >= 6
              ? 'Cần Admin xác minh để mở lại.'
              : failures === 3
                ? 'Sai 3 lần. Thử lại sau 5 phút.'
                : 'Khuôn mặt chưa khớp. Số lần sai ' + failures + '/6.',
        };
      }
      if (check.result !== 'match')
        return {
          error:
            check.result === 'unverified'
              ? 'Cần ảnh chân dung eKYC hợp lệ trước khi Online. Tài khoản demo không có ảnh đối chiếu.'
              : 'Chưa xác minh được khuôn mặt. Hãy thử lại ở nơi đủ sáng.',
        };
      if (
        (await this.profile.workStatus(id).catch(() => null))?.status !== CaregiverStatus.APPROVED
      )
        return { error: 'Chưa xác nhận được trạng thái phê duyệt hồ sơ.' };
      const session = randomUUID();
      await m.query(
        `UPDATE work_sessions SET first_turn=NULL,session_id=$2,lat=$3,lon=$4,verified_at=clock_timestamp(),last_seen=clock_timestamp(),paused_at=NULL,missed=0,failures=0,locked_until=NULL WHERE caregiver_id=$1`,
        [id, session, dto.lat, dto.lon],
      );
      return { session };
    });
    if (result.error) throw conflict(result.error);
    return result;
  }
  async update(id: string, dto: Ping | Control) {
    await this.locked(id, async (r, m) => {
      if (
        !r.session_id ||
        r.session_id !== dto.session ||
        !['PAUSED', 'STALE', 'AVAILABLE'].includes(state(r))
      )
        throw conflict('Phiên đã hết hạn hoặc thay đổi thiết bị. Hãy quét lại.');
      if ('lat' in dto)
        await m.query(
          'UPDATE work_sessions SET last_seen=clock_timestamp(),lat=$2,lon=$3 WHERE caregiver_id=$1',
          [id, dto.lat, dto.lon],
        );
      else if (dto.action === 'stop')
        await m.query('UPDATE work_sessions SET ' + clear + ' WHERE caregiver_id=$1', [id]);
      else if (dto.action === 'pause')
        await m.query(
          'UPDATE work_sessions SET paused_at=coalesce(paused_at,clock_timestamp()) WHERE caregiver_id=$1',
          [id],
        );
      else if (r.paused_at)
        await m.query('UPDATE work_sessions SET paused_at=NULL,missed=0 WHERE caregiver_id=$1', [
          id,
        ]);
    });
    return this.view(id);
  }
  reviews() {
    return this.db.query(
      'SELECT caregiver_id,failures,issued_at FROM work_sessions WHERE failures>=6 ORDER BY issued_at',
    );
  }
  async reset(id: string, admin: string) {
    await this.db.query(
      'UPDATE work_sessions SET failures=0,locked_until=NULL,reviewed_by=$2,reviewed_at=now() WHERE caregiver_id=$1 AND failures>=6',
      [id, admin],
    );
    return { ok: true };
  }
}
