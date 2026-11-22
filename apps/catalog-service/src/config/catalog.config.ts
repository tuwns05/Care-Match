import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { BaseEnvironmentVariables, validateEnvironment } from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';

export class CatalogEnvVariables extends BaseEnvironmentVariables {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  CATALOG_SERVICE_PORT: number = SERVICE_PORTS['catalog-service'];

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
  CATALOG_DB_SCHEMA: string = 'catalog_db';

  @IsOptional()
  @IsString()
  CATALOG_DB_USER: string = 'catalog_role';

  @IsOptional()
  @IsString()
  CATALOG_DB_PASSWORD: string = 'catalog_example_password';
}

export function validateCatalogEnv(config: Record<string, unknown>): CatalogEnvVariables {
  return validateEnvironment(config, CatalogEnvVariables);
}
