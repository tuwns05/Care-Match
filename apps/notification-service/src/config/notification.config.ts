import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { DatabaseEnvVariables, validateEnvironment } from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';

export class NotificationEnvVariables extends DatabaseEnvVariables {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  NOTIFICATION_SERVICE_PORT: number = SERVICE_PORTS['notification-service'];

  @IsOptional()
  @IsString()
  NOTIFICATION_DB_NAME: string = 'notification_db';

  @IsOptional()
  @IsString()
  NOTIFICATION_DB_USER: string = 'notification_role';

  @IsOptional()
  @IsString()
  NOTIFICATION_DB_PASSWORD: string = 'notification_example_password';
}

export function validateNotificationEnv(config: Record<string, unknown>): NotificationEnvVariables {
  return validateEnvironment(config, NotificationEnvVariables);
}
