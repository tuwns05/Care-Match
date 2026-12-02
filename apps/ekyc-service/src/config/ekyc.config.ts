import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { DatabaseEnvVariables, validateEnvironment } from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';

export class EkycEnvVariables extends DatabaseEnvVariables {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  EKYC_SERVICE_PORT: number = SERVICE_PORTS['ekyc-service'];

  @IsOptional()
  @IsString()
  EKYC_DB_NAME: string = 'ekyc_db';

  @IsOptional()
  @IsString()
  EKYC_DB_USER: string = 'ekyc_role';

  @IsOptional()
  @IsString()
  EKYC_DB_PASSWORD: string = 'ekyc_example_password';

  @IsOptional()
  @IsString()
  EKYC_PROVIDER: string = 'local';
}

export function validateEkycEnv(config: Record<string, unknown>): EkycEnvVariables {
  return validateEnvironment(config, EkycEnvVariables);
}
