import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import {
  AllExceptionsFilter,
  createValidationPipe,
  RedactingLogger,
  setupSwagger,
} from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: new RedactingLogger('CatalogService'),
  });

  app.use(cookieParser());
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());

  setupSwagger(app, {
    title: 'Care Platform - Catalog Service',
    description: 'Dịch vụ quản lý danh mục gói chăm sóc và mã khuyến mãi',
  });

  const port = Number(
    process.env.CATALOG_SERVICE_PORT || process.env.PORT || SERVICE_PORTS['catalog-service'],
  );
  await app.listen(port);
}

bootstrap();
