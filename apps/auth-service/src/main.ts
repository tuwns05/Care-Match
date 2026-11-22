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
    logger: new RedactingLogger('AuthService'),
  });

  app.use(cookieParser());
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());

  setupSwagger(app, {
    title: 'Care Platform - Auth Service',
    description: 'Dịch vụ xác thực và quản lý tài khoản người dùng',
  });

  const port = Number(
    process.env.AUTH_SERVICE_PORT || process.env.PORT || SERVICE_PORTS['auth-service'],
  );
  await app.listen(port);
}

bootstrap();
