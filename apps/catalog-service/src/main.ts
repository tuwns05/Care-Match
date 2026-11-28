import { bootstrapApp } from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';
import { AppModule } from './app.module';

bootstrapApp(AppModule, {
  loggerContext: 'CatalogService',
  swaggerTitle: 'Care Platform - Catalog Service',
  swaggerDescription: 'Dịch vụ quản lý danh mục gói chăm sóc và mã khuyến mãi',
  portEnvVar: 'CATALOG_SERVICE_PORT',
  defaultPort: SERVICE_PORTS['catalog-service'],
});
