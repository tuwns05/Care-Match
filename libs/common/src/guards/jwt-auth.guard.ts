import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { JwtUserPayload } from '@app/contracts';
import { IS_INTERNAL_KEY, IS_PUBLIC_KEY } from '../decorators/public.decorator';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly jwtService: JwtService;

  constructor(
    private readonly reflector: Reflector,
    @Optional() jwtService?: JwtService,
  ) {
    this.jwtService =
      jwtService ??
      new JwtService({
        secret: process.env.JWT_ACCESS_SECRET || 'dev_jwt_access_secret_change_in_prod',
      });
  }

  canActivate(context: ExecutionContext): boolean {
    const isInternal = this.reflector.getAllAndOverride<boolean>(IS_INTERNAL_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const request = context.switchToHttp().getRequest<Request & { user?: JwtUserPayload }>();

    if (isInternal || request.path?.startsWith('/internal')) {
      return true;
    }

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const token = this.extractTokenFromHeader(request);

    if (isPublic) {
      if (token) {
        try {
          const secret = process.env.JWT_ACCESS_SECRET || 'dev_jwt_access_secret_change_in_prod';
          request.user = this.jwtService.verify<JwtUserPayload>(token, { secret });
        } catch {
          // Ignore invalid optional token on public endpoint
        }
      }
      return true;
    }

    if (!token) {
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Thiếu mã xác thực Bearer token',
        details: [],
      });
    }

    try {
      const secret = process.env.JWT_ACCESS_SECRET || 'dev_jwt_access_secret_change_in_prod';
      const payload = this.jwtService.verify<JwtUserPayload>(token, { secret });
      request.user = payload;
      return true;
    } catch {
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'INVALID_TOKEN',
        message: 'Mã xác thực không hợp lệ hoặc đã hết hạn',
        details: [],
      });
    }
  }

  private extractTokenFromHeader(request: Request): string | undefined {
    const authHeader = request.headers.authorization;
    if (!authHeader) {
      return undefined;
    }
    const [type, token] = authHeader.split(' ');
    return type === 'Bearer' && token ? token : undefined;
  }
}
