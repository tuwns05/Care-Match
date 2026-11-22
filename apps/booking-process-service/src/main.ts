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
    logger: new RedactingLogger('BookingProcessService'),
  });

  app.use(cookieParser());
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());

  setupSwagger(app, {
    title: 'Care Platform - Booking Process Service',
    description: 'Dịch vụ điều phối đặt lịch (Saga), ghép cặp nhân viên (Qdrant/Simple) và báo cáo',
  });

  const port = Number(
    process.env.BOOKING_PROCESS_SERVICE_PORT ||
      process.env.PORT ||
      SERVICE_PORTS['booking-process-service'],
  );
  await app.listen(port);
}

bootstrap();
