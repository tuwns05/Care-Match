import { Module } from '@nestjs/common';
import { HealthModule } from '@app/common';
import { SERVICE_NAMES } from '@app/contracts';

@Module({
  imports: [
    HealthModule.register({
      serviceName: SERVICE_NAMES.API_GATEWAY,
      checkDatabase: false,
      checkRedis: false,
    }),
  ],
})
export class GatewayHealthModule {}
