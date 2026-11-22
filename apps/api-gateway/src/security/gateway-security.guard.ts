import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,
  Optional,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { AppException } from '@app/common';
import { PUBLIC_GATEWAY_ROUTES } from '../config/gateway.config';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

@Injectable()
export class GatewaySecurityGuard implements CanActivate {
  private readonly jwtService: JwtService;
  private readonly buckets = new Map<string, RateLimitBucket>();

  constructor(@Optional() jwtService?: JwtService) {
    this.jwtService =
      jwtService ??
      new JwtService({
        secret: process.env.JWT_ACCESS_SECRET || 'dev_jwt_access_secret_change_in_prod',
      });
  }

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const cleanPath = (req.originalUrl || req.url || req.path || '').split('?')[0];

    // 1. Block any /internal route strictly
    if (
      cleanPath === '/internal' ||
      cleanPath.startsWith('/internal/') ||
      cleanPath === '/api/v1/internal' ||
      cleanPath.startsWith('/api/v1/internal/') ||
      cleanPath.includes('/internal/')
    ) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'INTERNAL_ROUTE_BLOCKED',
        'Đường dẫn nội bộ không được phép truy cập qua cổng API Gateway',
      );
    }

    // 2. Rate limiting per client IP
    this.enforceRateLimit(req);

    // 3. Check public route allowlist (including /health and /docs)
    if (cleanPath.startsWith('/docs') || this.isPublicRoute(req.method, cleanPath)) {
      return true;
    }

    // 4. Verify JWT on non-public routes
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Thiếu mã xác thực Bearer token',
      );
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'Thiếu mã xác thực Bearer token',
      );
    }

    try {
      const secret = process.env.JWT_ACCESS_SECRET || 'dev_jwt_access_secret_change_in_prod';
      this.jwtService.verify(token, { secret });
      return true;
    } catch {
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_TOKEN',
        'Mã xác thực không hợp lệ hoặc đã hết hạn',
      );
    }
  }

  private isPublicRoute(method: string, path: string): boolean {
    const upperMethod = method.toUpperCase();
    return PUBLIC_GATEWAY_ROUTES.some(
      (rule) => rule.method === upperMethod && rule.pattern.test(path),
    );
  }

  private enforceRateLimit(req: Request): void {
    const ttlMs = Number(process.env.RATE_LIMIT_TTL_MS || 60000);
    const maxRequests = Number(process.env.RATE_LIMIT_MAX || 100);
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();

    const bucket = this.buckets.get(key);
    if (!bucket || now >= bucket.resetAt) {
      this.buckets.set(key, { count: 1, resetAt: now + ttlMs });
      return;
    }

    bucket.count += 1;
    if (bucket.count > maxRequests) {
      throw new AppException(
        HttpStatus.TOO_MANY_REQUESTS,
        'RATE_LIMITED',
        'Bạn đã gửi quá nhiều yêu cầu, vui lòng thử lại sau',
      );
    }
  }
}
