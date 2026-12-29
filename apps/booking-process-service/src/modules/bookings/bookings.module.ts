import { AddressesController } from './addresses.controller';
import { BillingService } from './billing.service';
import { EvidenceService } from './evidence.service';
import { EvidenceController } from './evidence.controller';
import { ScheduledBoardService } from './scheduled-board.service';
import { ScheduledActionsService } from './scheduled-actions.service';
import { JourneyService } from './journey.service';
import { WorkSessionController } from './work-session.controller';
import { WorkSessionService } from './work-session.service';
import { ShiftService } from './shift.service';
import { AttendanceService } from './attendance.service';
import { DispatchService } from './dispatch.service';
import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { InternalHttpModule } from '@app/http-client';
import { AuthClient } from '../../clients/auth.client';
import { CatalogClient } from '../../clients/catalog.client';
import { NotificationClient } from '../../clients/notification.client';
import { PaymentClient } from '../../clients/payment.client';
import { SchedulingClient } from '../../clients/scheduling.client';
import { MatchingModule } from '../matching/matching.module';
import { BookingsInternalController } from './bookings-internal.controller';
import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';
import { BookingStatusHistoryEntity } from './entities/booking-status-history.entity';
import { BookingEntity } from './entities/booking.entity';
import { BookingTimeoutsProcessor } from './timeouts/booking-timeouts.processor';
import { BOOKING_TIMEOUTS_QUEUE, BookingTimeoutsService } from './timeouts/booking-timeouts.queue';

@Module({
  imports: [
    TypeOrmModule.forFeature([BookingEntity, BookingStatusHistoryEntity]),
    BullModule.registerQueue({
      name: BOOKING_TIMEOUTS_QUEUE,
    }),
    InternalHttpModule,
    MatchingModule,
  ],
  controllers: [
    AddressesController,
    EvidenceController,
    WorkSessionController,
    BookingsController,
    BookingsInternalController,
  ],
  providers: [
    BillingService,
    EvidenceService,
    ScheduledBoardService,
    ScheduledActionsService,
    JourneyService,
    WorkSessionService,
    ShiftService,
    AttendanceService,
    DispatchService,
    BookingsService,
    BookingTimeoutsService,
    BookingTimeoutsProcessor,
    CatalogClient,
    SchedulingClient,
    PaymentClient,
    NotificationClient,
    AuthClient,
  ],
})
export class BookingsModule {}
