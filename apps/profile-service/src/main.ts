import { bootstrapApp } from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';
import { AppModule } from './app.module';

bootstrapApp(AppModule, {
  loggerContext: 'ProfileService',
  swaggerTitle: 'Care Platform - Profile Service',
  swaggerDescription: 'Dịch vụ quản lý hồ sơ người bệnh, nhân viên chăm sóc và đánh giá/khiếu nại',
  portEnvVar: 'PROFILE_SERVICE_PORT',
  defaultPort: SERVICE_PORTS['profile-service'],
  bodyLimit: '10mb',
});
