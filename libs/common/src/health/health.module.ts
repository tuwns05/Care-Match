import {
  Controller,
  DynamicModule,
  Get,
  Inject,
  Injectable,
  Module,
  Optional,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import Redis from 'ioredis';
import { Public } from '../decorators/public.decorator';

export const HEALTH_OPTIONS = 'HEALTH_OPTIONS';

export interface HealthIndicatorResult {
  status: 'up' | 'down';
  optional?: boolean;
  details?: string;
}

export type CustomHealthIndicator = () => Promise<Record<string, HealthIndicatorResult>>;

export interface HealthModuleOptions {
  serviceName: string;
  checkDatabase?: boolean;
  checkRedis?: boolean;
  redisUrl?: string;
  customIndicators?: CustomHealthIndicator[];
}

@Injectable()
export class HealthService {
  constructor(
    @Inject(HEALTH_OPTIONS) private readonly options: HealthModuleOptions,
    @Optional() private readonly dataSource?: DataSource,
  ) {}

  async check() {
    const components: Record<string, { status: 'up' | 'down'; details?: string }> = {
      app: { status: 'up' },
    };

    let overallStatus: 'ok' | 'degraded' = 'ok';

    if (this.options.checkDatabase) {
      try {
        if (this.dataSource && this.dataSource.isInitialized) {
          await this.dataSource.query('SELECT 1');
          components.postgres = { status: 'up' };
        } else {
          components.postgres = { status: 'down', details: 'DataSource not initialized' };
          overallStatus = 'degraded';
        }
      } catch (err) {
        components.postgres = {
          status: 'down',
          details: err instanceof Error ? err.message : 'Database connection error',
        };
        overallStatus = 'degraded';
      }
    }

    if (this.options.checkRedis) {
      const redisUrl = this.options.redisUrl || process.env.REDIS_URL || 'redis://127.0.0.1:6379';
      const redis = new Redis(redisUrl, {
        lazyConnect: true,
        connectTimeout: 1500,
        maxRetriesPerRequest: 0,
        retryStrategy: () => null,
      });
      try {
        await redis.connect();
        const pong = await redis.ping();
        components.redis = { status: pong === 'PONG' ? 'up' : 'down' };
        if (pong !== 'PONG') {
          overallStatus = 'degraded';
        }
      } catch (err) {
        components.redis = {
          status: 'down',
          details: err instanceof Error ? err.message : 'Redis connection error',
        };
        overallStatus = 'degraded';
      } finally {
        redis.disconnect();
      }
    }

    if (this.options.customIndicators) {
      for (const indicator of this.options.customIndicators) {
        const result = await indicator();
        for (const [name, info] of Object.entries(result)) {
          components[name] = {
            status: info.status,
            ...(info.details ? { details: info.details } : {}),
          };
          if (info.status === 'down') {
            overallStatus = 'degraded';
          }
        }
      }
    }

    return {
      status: overallStatus,
      service: this.options.serviceName,
      timestamp: new Date().toISOString(),
      components,
    };
  }
}

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Kiểm tra tình trạng hoạt động của service và kết nối hạ tầng' })
  async getHealth() {
    return this.healthService.check();
  }
}

@Module({})
export class HealthModule {
  static register(options: HealthModuleOptions): DynamicModule {
    return {
      module: HealthModule,
      controllers: [HealthController],
      providers: [
        {
          provide: HEALTH_OPTIONS,
          useValue: options,
        },
        HealthService,
      ],
      exports: [HealthService],
    };
  }
}
