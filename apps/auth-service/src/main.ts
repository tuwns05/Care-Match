import { bootstrapApp } from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';
import { AppModule } from './app.module';

bootstrapApp(AppModule, {
  loggerContext: 'AuthService',
  swaggerTitle: 'Care Platform - Auth Service',
  swaggerDescription: 'Dịch vụ xác thực và quản lý tài khoản người dùng',
  portEnvVar: 'AUTH_SERVICE_PORT',
  defaultPort: SERVICE_PORTS['auth-service'],
});
