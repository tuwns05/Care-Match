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
import { validatePaymentEnv } from './config/payment.config';
import { PaymentEntity } from './modules/payments/entities/payment.entity';
import { PaymentsModule } from './modules/payments/payments.module';
import { WalletTransactionEntity } from './modules/wallet/entities/wallet-transaction.entity';
import { WalletEntity } from './modules/wallet/entities/wallet.entity';
import { WalletModule } from './modules/wallet/wallet.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validatePaymentEnv,
    }),
    TypeOrmModule.forRoot(
      buildTypeOrmModuleOptions(SERVICE_NAMES.PAYMENT, [PaymentEntity, WalletEntity, WalletTransactionEntity]),
    ),
    JwtModule.register({
      secret: process.env.JWT_ACCESS_SECRET || 'dev_jwt_access_secret_change_in_prod',
    }),
    HealthModule.register({
      serviceName: SERVICE_NAMES.PAYMENT,
      checkDatabase: true,
      checkRedis: false,
    }),
    PaymentsModule,
    WalletModule,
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
