import { bootstrapApp } from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';
import { AppModule } from './app.module';

bootstrapApp(AppModule, {
  loggerContext: 'BookingProcessService',
  swaggerTitle: 'Care Platform - Booking Process Service',
  swaggerDescription:
    'Dịch vụ điều phối đặt lịch (Saga), ghép cặp nhân viên (Qdrant/Simple) và báo cáo',
  bodyLimit: '1mb',
  portEnvVar: 'BOOKING_PROCESS_SERVICE_PORT',
  defaultPort: SERVICE_PORTS['booking-process-service'],
});
