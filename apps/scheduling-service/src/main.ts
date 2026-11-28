import { bootstrapApp } from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';
import { AppModule } from './app.module';

bootstrapApp(AppModule, {
  loggerContext: 'SchedulingService',
  swaggerTitle: 'Care Platform - Scheduling Service',
  swaggerDescription: 'Dịch vụ quản lý lịch làm việc và khóa giữ ca nhân viên',
  portEnvVar: 'SCHEDULING_SERVICE_PORT',
  defaultPort: SERVICE_PORTS['scheduling-service'],
});
