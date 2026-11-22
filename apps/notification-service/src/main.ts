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
    logger: new RedactingLogger('NotificationService'),
  });

  app.use(cookieParser());
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());

  setupSwagger(app, {
    title: 'Care Platform - Notification Service',
    description: 'Dịch vụ gửi thông báo và tin nhắn trao đổi theo đơn đặt lịch',
  });

  const port = Number(
    process.env.NOTIFICATION_SERVICE_PORT ||
      process.env.PORT ||
      SERVICE_PORTS['notification-service'],
  );
  await app.listen(port);
}

bootstrap();
