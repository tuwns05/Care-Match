import { bootstrapApp } from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';
import { AppModule } from './app.module';

bootstrapApp(AppModule, {
  loggerContext: 'CareRecordService',
  swaggerTitle: 'Care Platform - Care Record Service',
  swaggerDescription: 'Dịch vụ lưu trữ hồ sơ theo dõi sinh hiệu và ghi chú ca chăm sóc',
  portEnvVar: 'CARE_RECORD_SERVICE_PORT',
  defaultPort: SERVICE_PORTS['care-record-service'],
});
