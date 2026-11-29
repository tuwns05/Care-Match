import { HttpStatus, Injectable, OnModuleDestroy } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { Request, Response } from 'express';
import Redis from 'ioredis';
import { Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { AppException } from '@app/common';
import { JwtUserPayload, Role } from '@app/contracts';
import { UserEntity } from '../users/entities/user.entity';
import { LoginDto, RegisterDto } from './dto/auth.dto';

const REFRESH_COOKIE_NAME = 'refresh_token';
const REFRESH_TTL_SECONDS = 7 * 24 * 60 * 60;

export function sanitizeUser(user: UserEntity) {
  return {
    id: user.id,
    email: user.email,
    phone: user.phone,
    fullName: user.fullName,
    avatarUrl: user.avatarUrl,
    role: user.role,
    status: user.status,
    statusReason: user.statusReason,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

@Injectable()
export class AuthService implements OnModuleDestroy {
  private readonly redis: Redis;

  constructor(
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    private readonly jwtService: JwtService,
  ) {
    this.redis = new Redis(process.env.REDIS_URL || 'redis://127.0.0.1:6379', {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
    });
    this.redis.on('error', () => {
      // Handled per-operation so Redis disconnects don't crash the process
    });
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.redis.quit();
    } catch {
      this.redis.disconnect();
    }
  }

  async register(dto: RegisterDto) {
    if (dto.role === Role.ADMIN) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'ADMIN_REGISTER_FORBIDDEN',
        'Không được phép tự đăng ký tài khoản ADMIN',
      );
    }

    const email = dto.email.trim().toLowerCase();
    const phone = dto.phone.trim();

    const existing = await this.userRepo.findOne({
      where: [{ email }, { phone }],
    });
    if (existing) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'USER_ALREADY_EXISTS',
        'Email hoặc số điện thoại đã được sử dụng',
      );
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const user = this.userRepo.create({
      email,
      phone,
      passwordHash,
      fullName: dto.fullName?.trim() || null,
      role: dto.role,
      status: 'ACTIVE',
    });

    const saved = await this.userRepo.save(user);
    return sanitizeUser(saved);
  }

  async login(dto: LoginDto, res: Response) {
    const identifier = dto.emailOrPhone.trim();
    const user = await this.userRepo.findOne({
      where: [{ email: identifier.toLowerCase() }, { phone: identifier }],
    });

    if (!user || !(await bcrypt.compare(dto.password, user.passwordHash))) {
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_CREDENTIALS',
        'Thông tin đăng nhập không chính xác',
      );
    }

    if (user.status !== 'ACTIVE') {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'ACCOUNT_NOT_ACTIVE',
        'Tài khoản hiện đang bị khóa hoặc chưa kích hoạt',
      );
    }

    const accessToken = this.signAccessToken(user);
    const jti = uuidv4();
    const refreshToken = this.signRefreshToken(user, jti);

    await this.redis.set(this.refreshKey(user.id, jti), '1', 'EX', REFRESH_TTL_SECONDS);
    this.setRefreshCookie(res, refreshToken);

    return {
      accessToken,
      user: sanitizeUser(user),
    };
  }

  async refresh(req: Request, res: Response) {
    const token = req.cookies?.[REFRESH_COOKIE_NAME];
    if (!token) {
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        'MISSING_REFRESH_TOKEN',
        'Thiếu refresh token trong cookie',
      );
    }

    let payload: JwtUserPayload & { jti?: string };
    try {
      payload = this.jwtService.verify(token, {
        secret: this.refreshSecret(),
      });
    } catch {
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_REFRESH_TOKEN',
        'Refresh token không hợp lệ hoặc đã hết hạn',
      );
    }

    if (!payload.jti) {
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_REFRESH_TOKEN',
        'Refresh token không hợp lệ',
      );
    }

    const exists = await this.redis.get(this.refreshKey(payload.sub, payload.jti));
    if (!exists) {
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        'REFRESH_TOKEN_REVOKED',
        'Phiên đăng nhập đã hết hạn hoặc bị thu hồi',
      );
    }

    const user = await this.userRepo.findOne({ where: { id: payload.sub } });
    if (!user || user.status !== 'ACTIVE') {
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        'ACCOUNT_NOT_ACTIVE',
        'Tài khoản không còn hoạt động',
      );
    }

    // Rotate refresh token
    await this.redis.del(this.refreshKey(payload.sub, payload.jti));
    const newJti = uuidv4();
    const newRefreshToken = this.signRefreshToken(user, newJti);
    await this.redis.set(this.refreshKey(user.id, newJti), '1', 'EX', REFRESH_TTL_SECONDS);
    this.setRefreshCookie(res, newRefreshToken);

    return {
      accessToken: this.signAccessToken(user),
    };
  }

  async logout(user: JwtUserPayload, req: Request, res: Response) {
    const token = req.cookies?.[REFRESH_COOKIE_NAME];
    if (token) {
      try {
        const payload = this.jwtService.verify<JwtUserPayload & { jti?: string }>(token, {
          secret: this.refreshSecret(),
        });
        if (payload.jti && payload.sub === user.sub) {
          await this.redis.del(this.refreshKey(payload.sub, payload.jti));
        }
      } catch {
        // Ignore expired/invalid refresh token during logout
      }
    }

    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/' });
    return { success: true };
  }

  private signAccessToken(user: UserEntity): string {
    return this.jwtService.sign(
      { sub: user.id, email: user.email, role: user.role },
      {
        secret: process.env.JWT_ACCESS_SECRET || 'dev_jwt_access_secret_change_in_prod',
        expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
      },
    );
  }

  private signRefreshToken(user: UserEntity, jti: string): string {
    return this.jwtService.sign(
      { sub: user.id, role: user.role, jti },
      {
        secret: this.refreshSecret(),
        expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
      },
    );
  }

  private refreshSecret(): string {
    return process.env.JWT_REFRESH_SECRET || 'dev_jwt_refresh_secret_change_in_prod';
  }

  private refreshKey(userId: string, jti: string): string {
    return `auth:refresh:${userId}:${jti}`;
  }

  private setRefreshCookie(res: Response, token: string): void {
    res.cookie(REFRESH_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: REFRESH_TTL_SECONDS * 1000,
      path: '/',
    });
  }
}
