import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppException } from '@app/common';
import { BookingStatus, JwtUserPayload, Role } from '@app/contracts';
import { BookingInternalClient } from './booking-internal.client';
import { CreateCareRecordDto, GetCareRecordsQueryDto } from './dto/care-records.dto';
import { CareRecordEntity } from './entities/care-record.entity';

function serializeCareRecord(record: CareRecordEntity) {
  return {
    id: record.id,
    bookingId: record.bookingId,
    caregiverId: record.caregiverId,
    patientId: record.patientId,
    noteType: record.noteType,
    vitalSigns: record.vitalSigns,
    content: record.content,
    recordedAt: record.recordedAt.toISOString(),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

@Injectable()
export class CareRecordsService {
  constructor(
    @InjectRepository(CareRecordEntity)
    private readonly careRecordRepo: Repository<CareRecordEntity>,
    private readonly bookingClient: BookingInternalClient,
  ) {}

  async createCareRecord(caregiverId: string, dto: CreateCareRecordDto) {
    const booking = await this.bookingClient.getBookingSummary(dto.bookingId);

    if (booking.caregiverId !== caregiverId) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'CARE_RECORD_FORBIDDEN',
        'Bạn không phải nhân viên phụ trách đơn đặt lịch này',
      );
    }

    if (
      booking.status !== BookingStatus.IN_PROGRESS &&
      booking.status !== BookingStatus.COMPLETED
    ) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'CARE_RECORD_BOOKING_NOT_ACTIVE',
        'Chỉ được ghi hồ sơ chăm sóc khi ca đang thực hiện hoặc đã hoàn tất',
      );
    }

    const record = this.careRecordRepo.create({
      bookingId: dto.bookingId,
      caregiverId,
      patientId: booking.patientId,
      noteType: dto.noteType,
      vitalSigns: dto.vitalSigns ?? null,
      content: dto.content.trim(),
      recordedAt: dto.recordedAt ? new Date(dto.recordedAt) : new Date(),
    });

    // Do not log vitalSigns or content (sensitive medical data)
    const saved = await this.careRecordRepo.save(record);
    return serializeCareRecord(saved);
  }

  async getCareRecordsByBooking(user: JwtUserPayload, query: GetCareRecordsQueryDto) {
    const booking = await this.bookingClient.getBookingSummary(query.bookingId);

    const isAllowed =
      user.role === Role.ADMIN ||
      booking.customerId === user.sub ||
      booking.caregiverId === user.sub;

    if (!isAllowed) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'CARE_RECORD_FORBIDDEN',
        'Bạn không có quyền xem hồ sơ chăm sóc của đơn này',
      );
    }

    const records = await this.careRecordRepo.find({
      where: { bookingId: query.bookingId },
      order: { recordedAt: 'ASC', createdAt: 'ASC' },
    });

    return {
      bookingId: query.bookingId,
      items: records.map(serializeCareRecord),
    };
  }
}
