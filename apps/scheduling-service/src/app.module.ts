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
import { validateSchedulingEnv } from './config/scheduling.config';
import { SchedulingHealthModule } from './health/scheduling-health.module';
import { ScheduleEntity } from './modules/schedules/entities/schedule.entity';
import { SchedulesModule } from './modules/schedules/schedules.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateSchedulingEnv,
    }),
    TypeOrmModule.forRoot(
      buildTypeOrmModuleOptions(SERVICE_NAMES.SCHEDULING, [ScheduleEntity]),
    ),
    JwtModule.register({
      secret: process.env.JWT_ACCESS_SECRET || 'dev_jwt_access_secret_change_in_prod',
    }),
    SchedulingHealthModule,
    SchedulesModule,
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
