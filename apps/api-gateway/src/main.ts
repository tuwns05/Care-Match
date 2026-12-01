import { bootstrapApp } from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';
import { AppModule } from './app.module';

bootstrapApp(AppModule, {
  loggerContext: 'ApiGateway',
  swaggerTitle: 'Care Platform - API Gateway',
  swaggerDescription: 'Cổng định tuyến thống nhất (/api/v1) cho hệ thống chăm sóc sức khỏe tại nhà',
  portEnvVar: 'API_GATEWAY_PORT',
  defaultPort: SERVICE_PORTS['api-gateway'],
  enableCors: true,
  bodyLimit: '10mb',
});
