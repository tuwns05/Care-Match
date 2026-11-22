import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { BaseEnvironmentVariables, validateEnvironment } from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';

export class NotificationEnvVariables extends BaseEnvironmentVariables {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  NOTIFICATION_SERVICE_PORT: number = SERVICE_PORTS['notification-service'];

  @IsOptional()
  @IsString()
  POSTGRES_HOST: string = '127.0.0.1';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  POSTGRES_PORT: number = 5432;

  @IsOptional()
  @IsString()
  POSTGRES_DB: string = 'care_platform';

  @IsOptional()
  @IsString()
  NOTIFICATION_DB_SCHEMA: string = 'notification_db';

  @IsOptional()
  @IsString()
  NOTIFICATION_DB_USER: string = 'notification_role';

  @IsOptional()
  @IsString()
  NOTIFICATION_DB_PASSWORD: string = 'notification_example_password';
}

export function validateNotificationEnv(
  config: Record<string, unknown>,
): NotificationEnvVariables {
  return validateEnvironment(config, NotificationEnvVariables);
}
