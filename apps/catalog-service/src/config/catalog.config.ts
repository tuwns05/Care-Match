import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { DatabaseEnvVariables, validateEnvironment } from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';

export class CatalogEnvVariables extends DatabaseEnvVariables {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  CATALOG_SERVICE_PORT: number = SERVICE_PORTS['catalog-service'];

  @IsOptional()
  @IsString()
  CATALOG_DB_NAME: string = 'catalog_db';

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
