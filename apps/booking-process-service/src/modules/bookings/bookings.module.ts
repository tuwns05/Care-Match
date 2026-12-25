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
  controllers: [BookingsController, BookingsInternalController],
  providers: [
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
