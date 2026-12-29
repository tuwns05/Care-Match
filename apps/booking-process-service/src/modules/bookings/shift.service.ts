import { Injectable } from '@nestjs/common';
import {
  IsString,
  MaxLength,
  IsBoolean,
  IsIn,
  ArrayMaxSize,
  IsArray,
  ValidateNested,
  Matches,
  IsOptional,
} from 'class-validator';
import { Type } from 'class-transformer';
import { DataSource } from 'typeorm';
import { AppException } from '@app/common';
import { InternalHttpClient } from '@app/http-client';
import { BookingStatus as S, JwtUserPayload, Role } from '@app/contracts';
import { BookingEntity as Booking } from './entities/booking.entity';
import { BookingStatusHistoryEntity as History } from './entities/booking-status-history.entity';
import { NotificationClient } from '../../clients/notification.client';
export class Field {
  @IsString() @Matches(/\S/) @MaxLength(80) label: string;
  @IsIn(['text', 'number']) type: 'text' | 'number';
  @IsString() @MaxLength(24) unit: string;
  @IsBoolean() required: boolean;
}
export class Template {
  @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => Field) fields: Field[];
}
class Answer {
  @IsString() @MaxLength(500) value: string;
  @IsString() @MaxLength(300) reason: string;
}
export class Report {
  @IsString() @Matches(/\S/) @MaxLength(3000) summary: string;
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => Answer)
  answers: Answer[];
}
export class Decision {
  @IsIn(['request', 'approve', 'reject', 'gps', 'verify', 'deny']) action: string;
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}
export interface Shift {
  fields?: Field[];
  report?: boolean;
  early?: 'pending' | 'approved' | 'rejected';
  requested?: number;
  approved?: number;
  gps?: 'pending' | 'verified' | 'denied';
  gpsReason?: string;
  gpsAt?: number;
  reviewer?: string;
  reviewNote?: string;
}
function invalid(message: string): never {
  throw new AppException(409, 'SHIFT_CONFLICT', message);
}
export function reportText(fields: Field[], dto: Report) {
  if (dto.answers.length !== fields.length) invalid('Mẫu báo cáo không khớp');
  const lines = [dto.summary.trim()];
  fields.forEach((field, i) => {
    const value = dto.answers[i].value.trim(),
      reason = dto.answers[i].reason.trim();
    if (!value && !reason && field.required)
      invalid('Cần nhập kết quả hoặc lý do cho ' + field.label);
    if (value && field.type === 'number' && !Number.isFinite(Number(value)))
      invalid('Cần nhập số cho ' + field.label);
    if (value || reason)
      lines.push(
        field.label + ': ' + (value ? value + ' ' + field.unit : 'Không thực hiện vì ' + reason),
      );
  });
  return lines.join('\n');
}
export function finishAt(shift: Shift | null, end: number, now: number) {
  if (shift?.early === 'approved' && shift.approved) return Math.min(end, shift.approved);
  if (now < end) invalid('Khách hàng cần xác nhận kết thúc sớm hoặc chờ đến giờ kết thúc');
  return end;
}
@Injectable()
export class ShiftService {
  constructor(
    private db: DataSource,
    private http: InternalHttpClient,
    private notify: NotificationClient,
  ) {}
  async template(id: string, dto?: Template) {
    if (dto)
      await this.db.query(
        'INSERT INTO shift_templates(service_id,fields) VALUES($1,$2::jsonb) ON CONFLICT(service_id) DO UPDATE SET fields=excluded.fields',
        [id, JSON.stringify(dto.fields)],
      );
    const [row] = await this.db.query('SELECT fields FROM shift_templates WHERE service_id=$1', [
      id,
    ]);
    return { fields: (row?.fields ?? []) as Field[] };
  }
  reviews() {
    return this.db.query(
      "SELECT id,start_time,shift->>'gpsReason' AS reason FROM bookings WHERE status='CONFIRMED' AND shift->>'gps'='pending' ORDER BY start_time",
    );
  }
  async report(id: string, cg: string, dto: Report) {
    return this.db.transaction(async (m) => {
      const b = await m.findOne(Booking, {
        where: { id, caregiverId: cg, status: S.IN_PROGRESS },
        lock: { mode: 'pessimistic_write' },
      });
      if (!b || !b.shift?.fields) invalid('Không có ca đang thực hiện');
      if (b.shift.report) return { saved: true };
      const content = reportText(b.shift.fields, dto);
      const base = process.env.CARE_RECORD_SERVICE_URL || 'http://127.0.0.1:3008';
      await this.http.request({
        method: 'POST',
        url: base + '/internal/shift-reports',
        data: { bookingId: id, patientId: b.patientId, caregiverId: cg, content },
      });
      b.shift.report = true;
      await m.save(b);
      return { saved: true };
    });
  }
  async decide(id: string, user: JwtUserPayload, dto: Decision) {
    const notice = await this.db.transaction(async (m) => {
      const b = await m.findOne(Booking, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (
        !b ||
        !b.caregiverId ||
        !b.grossAmount ||
        (!b.billing && !['WALLET', 'CASH'].includes(b.paymentProvider))
      )
        invalid('Ca không hợp lệ');
      const now = Date.now(),
        s = b.shift ?? {},
        a = dto.action;
      const staff = user.role === Role.CAREGIVER && user.sub === b.caregiverId;
      let recipient = b.caregiverId,
        body = '';
      if (now >= +b.endTime) invalid('Đã hết giờ ca');
      if (a === 'gps' || a === 'verify' || a === 'deny') {
        if (b.status !== S.CONFIRMED || !dto.reason?.trim()) invalid('Cần lý do và ca đã xác nhận');
        if (a === 'gps') {
          if (!staff || s.gps || now < +b.startTime - 30 * 60000)
            invalid('Không thể gửi yêu cầu GPS');
          s.gps = 'pending';
          s.gpsReason = dto.reason.trim();
          s.gpsAt = now;
          body = 'Yêu cầu kiểm tra vị trí đã gửi Admin';
        } else {
          if (user.role !== Role.ADMIN || s.gps !== 'pending')
            invalid('Không có yêu cầu chờ xử lý');
          s.gps = a === 'verify' ? 'verified' : 'denied';
          s.reviewer = user.sub;
          s.reviewNote = dto.reason.trim();
          if (a === 'verify') {
            b.status = S.ARRIVED;
            b.arrivedAt = new Date(s.gpsAt!);
            await m.insert(History, {
              bookingId: id,
              fromStatus: S.CONFIRMED,
              toStatus: S.ARRIVED,
              changedBy: user.sub,
              reason: 'Admin xác minh vị trí',
            });
          }
          body =
            a === 'verify'
              ? 'Admin đã xác nhận bạn đến nơi'
              : 'Admin từ chối xác minh. Vui lòng thử lại GPS';
        }
      } else {
        if (b.status !== S.IN_PROGRESS || !s.fields || s.early === 'approved')
          invalid('Không thể kết thúc sớm');
        if (a === 'request') {
          if (!staff || s.early === 'pending') invalid('Không thể gửi yêu cầu');
          s.early = 'pending';
          s.requested = now;
          recipient = b.customerId;
          body = 'Nhân viên đề nghị kết thúc ca sớm. Hãy xem trong lịch chăm sóc.';
        } else {
          if (user.role !== Role.CUSTOMER || user.sub !== b.customerId || s.early !== 'pending')
            invalid('Không có yêu cầu chờ duyệt');
          s.early = a === 'approve' ? 'approved' : 'rejected';
          if (a === 'approve') s.approved = now;
          body = a === 'approve' ? 'Khách đã duyệt kết thúc sớm' : 'Khách yêu cầu tiếp tục ca';
        }
      }
      b.shift = s;
      await m.save(b);
      return { recipient, body };
    });
    await this.notify.sendNotification({
      userId: notice.recipient,
      type: 'SHIFT_UPDATE',
      title: 'Cập nhật ca',
      body: notice.body,
      payload: { bookingId: id },
    });
    return { ok: true };
  }
}
