import { HttpModule } from '@nestjs/axios';
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { AllExceptionsFilter, RequestIdMiddleware } from '@app/common';
import { validateGatewayEnv } from './config/gateway.config';
import { GatewayHealthModule } from './health/gateway-health.module';
import { ProxyController } from './proxy/proxy.controller';
import { ProxyService } from './proxy/proxy.service';
import { GatewaySecurityGuard } from './security/gateway-security.guard';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateGatewayEnv,
    }),
    JwtModule.register({
      secret: process.env.JWT_ACCESS_SECRET || 'dev_jwt_access_secret_change_in_prod',
    }),
    HttpModule,
    GatewayHealthModule,
  ],
  controllers: [ProxyController],
  providers: [
    ProxyService,
    {
      provide: APP_GUARD,
      useClass: GatewaySecurityGuard,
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
