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
    logger: new RedactingLogger('PaymentService'),
  });

  app.use(cookieParser());
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());

  setupSwagger(app, {
    title: 'Care Platform - Payment Service',
    description: 'Dịch vụ thanh toán đơn đặt lịch và quản lý ví thu nhập nhân viên',
  });

  const port = Number(
    process.env.PAYMENT_SERVICE_PORT || process.env.PORT || SERVICE_PORTS['payment-service'],
  );
  await app.listen(port);
}

bootstrap();
