import { BullModule } from '@nestjs/bullmq';
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  AllExceptionsFilter,
  JwtAuthGuard,
  RequestIdMiddleware,
  RolesGuard,
} from '@app/common';
import { SERVICE_NAMES } from '@app/contracts';
import { buildTypeOrmModuleOptions } from '@app/database';
import { validateBookingEnv } from './config/booking.config';
import { BookingHealthModule } from './health/booking-health.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { BookingStatusHistoryEntity } from './modules/bookings/entities/booking-status-history.entity';
import { BookingEntity } from './modules/bookings/entities/booking.entity';
import { MatchingModule } from './modules/matching/matching.module';
import { ReportsModule } from './modules/reports/reports.module';

function parseRedisConnection(redisUrl: string) {
  try {
    const parsed = new URL(redisUrl);
    return {
      host: parsed.hostname || '127.0.0.1',
      port: Number(parsed.port || 6379),
      password: parsed.password || undefined,
    };
  } catch {
    return { host: '127.0.0.1', port: 6379 };
  }
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateBookingEnv,
    }),
    TypeOrmModule.forRoot(
      buildTypeOrmModuleOptions(SERVICE_NAMES.BOOKING_PROCESS, [
        BookingEntity,
        BookingStatusHistoryEntity,
      ]),
    ),
    BullModule.forRoot({
      connection: {
        ...parseRedisConnection(process.env.REDIS_URL || 'redis://127.0.0.1:6379'),
        lazyConnect: true,
      },
    }),
    JwtModule.register({
      secret: process.env.JWT_ACCESS_SECRET || 'dev_jwt_access_secret_change_in_prod',
    }),
    BookingHealthModule,
    MatchingModule,
    BookingsModule,
    ReportsModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_FILTER,
      useClass: AllExceptionsFilter,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}
