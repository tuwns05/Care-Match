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
import { validateCatalogEnv } from './config/catalog.config';
import { PromotionEntity } from './modules/promotions/entities/promotion.entity';
import { PromotionsModule } from './modules/promotions/promotions.module';
import { ServiceEntity } from './modules/services/entities/service.entity';
import { ServicesModule } from './modules/services/services.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateCatalogEnv,
    }),
    TypeOrmModule.forRoot(
      buildTypeOrmModuleOptions(SERVICE_NAMES.CATALOG, [ServiceEntity, PromotionEntity]),
    ),
    JwtModule.register({
      secret: process.env.JWT_ACCESS_SECRET || 'dev_jwt_access_secret_change_in_prod',
    }),
    HealthModule.register({
      serviceName: SERVICE_NAMES.CATALOG,
      checkDatabase: true,
      checkRedis: false,
    }),
    ServicesModule,
    PromotionsModule,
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
