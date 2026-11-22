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
    logger: new RedactingLogger('ApiGateway'),
  });

  app.use(cookieParser());
  app.enableCors({
    origin: process.env.CORS_ORIGIN?.split(',') || ['http://localhost:5173'],
    credentials: true,
  });
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());

  setupSwagger(app, {
    title: 'Care Platform - API Gateway',
    description: 'Cổng định tuyến thống nhất (/api/v1) cho hệ thống chăm sóc sức khỏe tại nhà',
  });

  const port = Number(
    process.env.API_GATEWAY_PORT || process.env.PORT || SERVICE_PORTS['api-gateway'],
  );
  await app.listen(port);
}

bootstrap();
