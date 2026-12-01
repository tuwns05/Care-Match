import { Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { json, urlencoded } from 'express';
import { RedactingLogger } from '../logger/redacting.logger';
import { createValidationPipe } from '../pipes/validation-pipe.config';
import { setupSwagger } from '../swagger/swagger';

export interface BootstrapAppOptions {
  loggerContext: string;
  swaggerTitle: string;
  swaggerDescription: string;
  portEnvVar: string;
  defaultPort: number;
  enableCors?: boolean;
  bodyLimit?: string;
}

export async function bootstrapApp(
  appModule: Type<unknown>,
  options: BootstrapAppOptions,
): Promise<void> {
  const app = await NestFactory.create(appModule, {
    logger: new RedactingLogger(options.loggerContext),
  });

  if (options.bodyLimit) {
    app.use(json({ limit: options.bodyLimit }));
    app.use(urlencoded({ limit: options.bodyLimit, extended: true }));
  }

  app.use(cookieParser());
  if (options.enableCors) {
    app.enableCors({
      origin: process.env.CORS_ORIGIN?.split(',') || ['http://localhost:5173'],
      credentials: true,
    });
  }
  app.useGlobalPipes(createValidationPipe());

  setupSwagger(app, {
    title: options.swaggerTitle,
    description: options.swaggerDescription,
  });

  const port = Number(process.env[options.portEnvVar] || process.env.PORT || options.defaultPort);
  await app.listen(port);
}
