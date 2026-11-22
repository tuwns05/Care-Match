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
    logger: new RedactingLogger('CareRecordService'),
  });

  app.use(cookieParser());
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());

  setupSwagger(app, {
    title: 'Care Platform - Care Record Service',
    description: 'Dịch vụ lưu trữ hồ sơ theo dõi sinh hiệu và ghi chú ca chăm sóc',
  });

  const port = Number(
    process.env.CARE_RECORD_SERVICE_PORT ||
      process.env.PORT ||
      SERVICE_PORTS['care-record-service'],
  );
  await app.listen(port);
}

bootstrap();
