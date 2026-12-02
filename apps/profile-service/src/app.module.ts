import { BullModule } from '@nestjs/bullmq';
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  AllExceptionsFilter,
  HealthModule,
  JwtAuthGuard,
  RequestIdMiddleware,
  RolesGuard,
} from '@app/common';
import { SERVICE_NAMES } from '@app/contracts';
import { buildTypeOrmModuleOptions } from '@app/database';
import { validateProfileEnv } from './config/profile.config';
import { CaregiversModule } from './modules/caregivers/caregivers.module';
import { CaregiverEntity } from './modules/caregivers/entities/caregiver.entity';
import { CertificateVerificationEntity } from './modules/caregivers/entities/certificate-verification.entity';
import { FeedbackEntity } from './modules/feedbacks/entities/feedback.entity';
import { FeedbacksModule } from './modules/feedbacks/feedbacks.module';
import { PatientEntity } from './modules/patients/entities/patient.entity';
import { PatientsModule } from './modules/patients/patients.module';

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
      validate: validateProfileEnv,
    }),
    TypeOrmModule.forRoot(
      buildTypeOrmModuleOptions(SERVICE_NAMES.PROFILE, [
        PatientEntity,
        CaregiverEntity,
        CertificateVerificationEntity,
        FeedbackEntity,
      ]),
    ),
    BullModule.forRoot({
      connection: {
        ...parseRedisConnection(process.env.REDIS_URL || 'redis://127.0.0.1:6379'),
        lazyConnect: true,
        maxRetriesPerRequest: null,
      },
    }),
    JwtModule.register({
      secret: process.env.JWT_ACCESS_SECRET || 'dev_jwt_access_secret_change_in_prod',
    }),
    HealthModule.register({
      serviceName: SERVICE_NAMES.PROFILE,
      checkDatabase: true,
      checkRedis: true,
    }),
    PatientsModule,
    CaregiversModule,
    FeedbacksModule,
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
