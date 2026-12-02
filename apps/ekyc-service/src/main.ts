import { bootstrapApp } from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';
import { AppModule } from './app.module';

bootstrapApp(AppModule, {
  loggerContext: 'EkycService',
  swaggerTitle: 'Care Platform - eKYC Service',
  swaggerDescription: 'Dịch vụ xác minh danh tính điện tử (eKYC) cho nhân viên chăm sóc',
  portEnvVar: 'EKYC_SERVICE_PORT',
  defaultPort: SERVICE_PORTS['ekyc-service'],
  bodyLimit: '10mb',
});
