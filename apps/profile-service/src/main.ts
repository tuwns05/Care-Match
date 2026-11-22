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
    logger: new RedactingLogger('ProfileService'),
  });

  app.use(cookieParser());
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());

  setupSwagger(app, {
    title: 'Care Platform - Profile Service',
    description: 'Dịch vụ quản lý hồ sơ người bệnh, nhân viên chăm sóc và đánh giá/khiếu nại',
  });

  const port = Number(
    process.env.PROFILE_SERVICE_PORT || process.env.PORT || SERVICE_PORTS['profile-service'],
  );
  await app.listen(port);
}

bootstrap();
