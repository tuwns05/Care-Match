import { plainToInstance, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min, validateSync } from 'class-validator';

export class BaseEnvironmentVariables {
  @IsOptional()
  @IsString()
  NODE_ENV: string = 'development';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT?: number;

  @IsOptional()
  @IsString()
  JWT_ACCESS_SECRET: string = 'dev_jwt_access_secret_change_in_prod';

  @IsOptional()
  @IsString()
  INTERNAL_API_KEY: string = 'dev_internal_api_key_change_in_prod';
}

export class DatabaseEnvVariables extends BaseEnvironmentVariables {
  @IsOptional()
  @IsString()
  POSTGRES_HOST: string = '127.0.0.1';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  POSTGRES_PORT: number = 5432;
}

export function validateEnvironment<T extends object>(
  config: Record<string, unknown>,
  envClass: new () => T = BaseEnvironmentVariables as unknown as new () => T,
): T {
  const validatedConfig = plainToInstance(envClass, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    const messages = errors
      .map((e) => `${e.property}: ${Object.values(e.constraints || {}).join(', ')}`)
      .join('; ');
    throw new Error(`Environment validation failed: ${messages}`);
  }
  return validatedConfig;
}
