import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { BaseEnvironmentVariables, validateEnvironment } from '@app/common';
import { SERVICE_PORTS } from '@app/contracts';

export class GatewayEnvVariables extends BaseEnvironmentVariables {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  API_GATEWAY_PORT: number = SERVICE_PORTS['api-gateway'];

  @IsOptional()
  @IsString()
  CORS_ORIGIN: string = 'http://localhost:5173';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  RATE_LIMIT_TTL_MS: number = 60000;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  RATE_LIMIT_MAX: number = 100;

  @IsOptional()
  @IsString()
  AUTH_SERVICE_URL: string = 'http://127.0.0.1:3001';

  @IsOptional()
  @IsString()
  PROFILE_SERVICE_URL: string = 'http://127.0.0.1:3002';

  @IsOptional()
  @IsString()
  CATALOG_SERVICE_URL: string = 'http://127.0.0.1:3003';

  @IsOptional()
  @IsString()
  SCHEDULING_SERVICE_URL: string = 'http://127.0.0.1:3004';

  @IsOptional()
  @IsString()
  PAYMENT_SERVICE_URL: string = 'http://127.0.0.1:3005';

  @IsOptional()
  @IsString()
  NOTIFICATION_SERVICE_URL: string = 'http://127.0.0.1:3006';

  @IsOptional()
  @IsString()
  BOOKING_PROCESS_SERVICE_URL: string = 'http://127.0.0.1:3007';

  @IsOptional()
  @IsString()
  CARE_RECORD_SERVICE_URL: string = 'http://127.0.0.1:3008';

  @IsOptional()
  @IsString()
  EKYC_SERVICE_URL: string = 'http://127.0.0.1:3009';
}

export function validateGatewayEnv(config: Record<string, unknown>): GatewayEnvVariables {
  return validateEnvironment(config, GatewayEnvVariables);
}

export interface PublicRouteRule {
  method: string;
  pattern: RegExp;
}

export const PUBLIC_GATEWAY_ROUTES: PublicRouteRule[] = [
  { method: 'GET', pattern: /^\/health$/ },
  { method: 'POST', pattern: /^\/api\/v1\/auth\/register$/ },
  { method: 'POST', pattern: /^\/api\/v1\/auth\/login$/ },
  { method: 'POST', pattern: /^\/api\/v1\/auth\/refresh$/ },
  { method: 'GET', pattern: /^\/api\/v1\/caregivers$/ },
  { method: 'GET', pattern: /^\/api\/v1\/caregivers\/[^/]+$/ },
  { method: 'GET', pattern: /^\/api\/v1\/caregivers\/[^/]+\/feedbacks$/ },
  { method: 'GET', pattern: /^\/api\/v1\/services$/ },
  { method: 'GET', pattern: /^\/api\/v1\/services\/[^/]+$/ },
  { method: 'POST', pattern: /^\/api\/v1\/payments\/webhook\/[^/]+$/ },
  { method: 'POST', pattern: /^\/api\/v1\/wallet\/deposit\/webhook\/payos$/ },
];
