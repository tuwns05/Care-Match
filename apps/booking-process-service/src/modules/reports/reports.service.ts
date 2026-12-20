import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BookingStatus } from '@app/contracts';
import { BookingEntity } from '../bookings/entities/booking.entity';
import { ReportSummaryQueryDto } from './dto/reports.dto';

interface StatusAggregateRow {
  status: BookingStatus;
  count: string;
  revenue: string | null;
}

@Injectable()
export class ReportsService {
  constructor(
    @InjectRepository(BookingEntity)
    private readonly bookingRepo: Repository<BookingEntity>,
  ) {}

  async getSummary(query: ReportSummaryQueryDto) {
    const qb = this.bookingRepo
      .createQueryBuilder('b')
      .select('b.status', 'status')
      .addSelect('COUNT(*)::text', 'count')
      .addSelect('COALESCE(SUM(b.total_amount), 0)::text', 'revenue')
      .groupBy('b.status');

    if (query.from) {
      qb.andWhere('b.created_at >= :from', { from: new Date(query.from) });
    }
    if (query.to) {
      qb.andWhere('b.created_at <= :to', { to: new Date(query.to) });
    }

    const rows = await qb.getRawMany<StatusAggregateRow>();

    const byStatus: Record<string, { count: number; revenue: number }> = {};
    let totalBookings = 0;
    let completedBookings = 0;
    let cancelledBookings = 0;
    let activeBookings = 0;
    let completedRevenue = 0;

    const activeSet = new Set<BookingStatus>([
      BookingStatus.SEARCHING_CAREGIVER,
      BookingStatus.WAITING_CAREGIVER,
      BookingStatus.PENDING_PAYMENT,
      BookingStatus.CONFIRMED,
      BookingStatus.IN_PROGRESS,
    ]);

    for (const row of rows) {
      const count = Number(row.count);
      const revenue = Number(row.revenue || 0);
      byStatus[row.status] = { count, revenue };
      totalBookings += count;
      if (row.status === BookingStatus.COMPLETED) {
        completedBookings += count;
        completedRevenue += revenue;
      } else if (row.status === BookingStatus.CANCELLED) {
        cancelledBookings += count;
      } else if (activeSet.has(row.status)) {
        activeBookings += count;
      }
    }

    const estimatedPlatformRevenue = Math.ceil(completedRevenue * 0.15);

    return {
      period: {
        from: query.from || null,
        to: query.to || null,
      },
      totalBookings,
      completedBookings,
      cancelledBookings,
      activeBookings,
      completedRevenue,
      estimatedPlatformRevenue,
      byStatus,
    };
  }
}
