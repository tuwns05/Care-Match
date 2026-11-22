import { Module } from '@nestjs/common';
import { HealthModule } from '@app/common';
import { SERVICE_NAMES } from '@app/contracts';

@Module({
  imports: [
    HealthModule.register({
      serviceName: SERVICE_NAMES.AUTH,
      checkDatabase: true,
      checkRedis: true,
    }),
  ],
})
export class AuthHealthModule {}
