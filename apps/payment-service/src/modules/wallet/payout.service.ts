import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppException } from '@app/common';
import { IsOptional, IsString, IsInt, Min, Max, Matches, MaxLength } from 'class-validator';
import { lock, post, platformId } from './booking-ledger';

export class Complaint {
  @IsOptional()
  @IsString()
  @MaxLength(60000)
  @Matches(/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/)
  photo?: string;
  @IsString() @Matches(/\S/) @MaxLength(1200) reason: string;
  @IsString() @Matches(/\S/) @MaxLength(4000) evidence: string;
}
export class Resolution {
  @IsString() @Matches(/\S/) @MaxLength(1200) decision: string;
  @IsInt() @Min(0) @Max(Number.MAX_SAFE_INTEGER) refund: number;
}
const conflict = () =>
  new AppException(
    409,
    'PAYOUT_CONFLICT',
    'Không thể xử lý yêu cầu này. Kiểm tra thời hạn, trạng thái và số tiền',
  );
export function apportion(held: number, charge: number, refund: number) {
  if (refund < 0 || refund > charge) throw conflict();
  // A refund can only reverse income that is still held by the platform.
  const reversed = charge ? Number((BigInt(held) * BigInt(refund)) / BigInt(charge)) : 0;
  return { remaining: held - reversed, platform: reversed - refund };
}
@Injectable()
export class PayoutService implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private busy = false;
  private logger = new Logger(PayoutService.name);
  constructor(private db: DataSource) {}
  onModuleInit() {
    const run = () =>
      void this.sweep().catch(() => this.logger.error('Không thể mở thu nhập. Sẽ thử lại.'));
    this.timer = setInterval(run, 30000);
    this.timer.unref();
    run();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  async sweep() {
    if (this.busy) return;
    this.busy = true;
    try {
      const due = await this.db.query(
        "SELECT booking_id FROM payout_windows WHERE status='waiting' AND release_at<=clock_timestamp() ORDER BY release_at LIMIT 100",
      );
      for (const row of due) {
        try {
          await this.db.transaction(async (m) => {
            const [w] = await m.query(
              "SELECT * FROM payout_windows WHERE booking_id=$1 AND status='waiting' AND release_at<=clock_timestamp() FOR UPDATE SKIP LOCKED",
              [row.booking_id],
            );
            if (!w) return;
            if (Number(w.held))
              await post(
                m,
                await lock(m, w.caregiver_id),
                Number(w.held),
                'CARE-' + w.booking_id,
                'Thu nhập sau thời hạn khiếu nại',
                'BOOKING_PAYOUT',
              );
            await m.query(
              "UPDATE payout_windows SET status='released',released_at=clock_timestamp() WHERE booking_id=$1",
              [w.booking_id],
            );
          });
        } catch {
          this.logger.error('Cần thử lại khoản thu nhập ' + row.booking_id);
        }
      }
    } finally {
      this.busy = false;
    }
  }
  list(customer?: string) {
    return this.db.query(
      `SELECT w.booking_id,w.status,w.release_at,w.decision,w.refund${customer ? '' : ',w.reason,w.evidence,w.opened_at,a.charge,a.provider,w.held,w.photo IS NOT NULL AS has_photo'}
 FROM payout_windows w JOIN booking_accounts a USING(booking_id)
 WHERE ${customer ? 'a.customer_id=$1' : "w.status='disputed'"} ORDER BY w.opened_at ASC NULLS LAST,w.release_at DESC`,
      customer ? [customer] : [],
    );
  }
  async photo(id: string) {
    const [row] = await this.db.query(
      "SELECT photo FROM payout_windows WHERE booking_id=$1 AND status='disputed'",
      [id],
    );
    if (!row) throw conflict();
    return row;
  }
  async complain(id: string, customer: string, dto: Complaint) {
    return this.db.transaction(async (m) => {
      const [w] = await m.query(
        `SELECT w.booking_id FROM payout_windows w JOIN booking_accounts a USING(booking_id)
 WHERE w.booking_id=$1 AND a.customer_id=$2 AND w.status='waiting' AND w.admin_id IS NULL AND w.release_at>clock_timestamp() FOR UPDATE OF w`,
        [id, customer],
      );
      if (!w) throw conflict();
      await m.query(
        "UPDATE payout_windows SET status='disputed',reason=$2,evidence=$3,photo=$4,opened_at=clock_timestamp() WHERE booking_id=$1",
        [id, dto.reason.trim(), dto.evidence.trim(), dto.photo ?? null],
      );
      return { ok: true };
    });
  }
  async resolve(id: string, admin: string, dto: Resolution) {
    return this.db.transaction(async (m) => {
      const [row] = await m.query(
        `SELECT w.*,a.customer_id,a.charge FROM payout_windows w JOIN booking_accounts a USING(booking_id)
 WHERE w.booking_id=$1 AND w.status='disputed' FOR UPDATE OF w`,
        [id],
      );
      if (!row) throw conflict();
      const { remaining, platform } = apportion(Number(row.held), Number(row.charge), dto.refund);
      if (dto.refund) {
        const platformWallet = await lock(m, platformId);
        const customer = await lock(m, row.customer_id);
        await post(m, customer, dto.refund, 'DISPUTE-' + id, 'Hoàn tiền khiếu nại', 'REFUND');
        await post(
          m,
          platformWallet,
          platform,
          'ADJUST-' + id,
          'Điều chỉnh khiếu nại',
          'PLATFORM_FEE',
        );
      }
      await m.query(
        `UPDATE payout_windows SET status='waiting',held=$2,admin_id=$3,decision=$4,refund=$5,resolved_at=clock_timestamp() WHERE booking_id=$1`,
        [id, remaining, admin, dto.decision.trim(), dto.refund],
      );
      return { ok: true };
    });
  }
}
