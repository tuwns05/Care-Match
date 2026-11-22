import { Module } from '@nestjs/common';
import { HealthModule } from '@app/common';
import { SERVICE_NAMES } from '@app/contracts';

@Module({
  imports: [
    HealthModule.register({
      serviceName: SERVICE_NAMES.CARE_RECORD,
      checkDatabase: true,
      checkRedis: false,
    }),
  ],
})
export class CareRecordHealthModule {}
