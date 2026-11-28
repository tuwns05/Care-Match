import { bootstrapApp } from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';
import { AppModule } from './app.module';

bootstrapApp(AppModule, {
  loggerContext: 'NotificationService',
  swaggerTitle: 'Care Platform - Notification Service',
  swaggerDescription: 'Dịch vụ gửi thông báo và tin nhắn trao đổi theo đơn đặt lịch',
  portEnvVar: 'NOTIFICATION_SERVICE_PORT',
  defaultPort: SERVICE_PORTS['notification-service'],
});
