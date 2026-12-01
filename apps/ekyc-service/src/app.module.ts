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
import { validateEkycEnv } from './config/ekyc.config';
import { EkycModule } from './modules/ekyc/ekyc.module';
import { EkycVerificationEntity } from './modules/ekyc/entities/ekyc-verification.entity';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEkycEnv,
    }),
    TypeOrmModule.forRoot(buildTypeOrmModuleOptions(SERVICE_NAMES.EKYC, [EkycVerificationEntity])),
    JwtModule.register({
      secret: process.env.JWT_ACCESS_SECRET || 'dev_jwt_access_secret_change_in_prod',
    }),
    HealthModule.register({
      serviceName: SERVICE_NAMES.EKYC,
      checkDatabase: true,
      checkRedis: false,
    }),
    EkycModule,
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
