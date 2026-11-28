import { bootstrapApp } from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';
import { AppModule } from './app.module';

bootstrapApp(AppModule, {
  loggerContext: 'PaymentService',
  swaggerTitle: 'Care Platform - Payment Service',
  swaggerDescription: 'Dịch vụ thanh toán đơn đặt lịch và quản lý ví thu nhập nhân viên',
  portEnvVar: 'PAYMENT_SERVICE_PORT',
  defaultPort: SERVICE_PORTS['payment-service'],
});
