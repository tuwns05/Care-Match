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
    logger: new RedactingLogger('SchedulingService'),
  });

  app.use(cookieParser());
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());

  setupSwagger(app, {
    title: 'Care Platform - Scheduling Service',
    description: 'Dịch vụ quản lý lịch làm việc và khóa giữ ca nhân viên',
  });

  const port = Number(
    process.env.SCHEDULING_SERVICE_PORT || process.env.PORT || SERVICE_PORTS['scheduling-service'],
  );
  await app.listen(port);
}

bootstrap();
