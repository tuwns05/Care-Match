import {
  ArgumentsHost,
  BadRequestException,
  ExecutionContext,
  ForbiddenException,
  NotImplementedException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import {
  EkycStatus,
  GATEWAY_ROUTE_PREFIXES,
  Role,
  SERVICE_NAMES,
  SERVICE_PORTS,
  SERVICE_SCHEMAS,
} from '@app/contracts';
import {
  AllExceptionsFilter,
  AppException,
  createPaginatedResult,
  InternalKeyGuard,
  JwtAuthGuard,
  PaginationQueryDto,
  redactSensitiveData,
  RolesGuard,
} from './index';

describe('libs/common unit tests', () => {
  describe('AllExceptionsFilter', () => {
    const filter = new AllExceptionsFilter();

    function createMockHost() {
      const json = jest.fn();
      const status = jest.fn().mockReturnValue({ json });
      const host = {
        switchToHttp: () => ({
          getResponse: () => ({ status }),
          getRequest: () => ({}),
        }),
      } as unknown as ArgumentsHost;
      return { host, status, json };
    }

    it('formats NotImplementedException into standardized 501 Vietnamese response', () => {
      const { host, status, json } = createMockHost();
      filter.catch(new NotImplementedException(), host);

      expect(status).toHaveBeenCalledWith(501);
      expect(json).toHaveBeenCalledWith({
        statusCode: 501,
        code: 'NOT_IMPLEMENTED',
        message: 'Chức năng chưa được cài đặt',
        details: [],
      });
    });

    it('formats custom AppException with code and field details', () => {
      const { host, status, json } = createMockHost();
      const err = new AppException(409, 'EMAIL_TAKEN', 'Email đã được sử dụng', [
        { field: 'email', message: 'Email đã tồn tại trong hệ thống' },
      ]);
      filter.catch(err, host);

      expect(status).toHaveBeenCalledWith(409);
      expect(json).toHaveBeenCalledWith({
        statusCode: 409,
        code: 'EMAIL_TAKEN',
        message: 'Email đã được sử dụng',
        details: [{ field: 'email', message: 'Email đã tồn tại trong hệ thống' }],
      });
    });

    it('formats class-validator BadRequestException array messages into details', () => {
      const { host, status, json } = createMockHost();
      filter.catch(new BadRequestException(['email không hợp lệ']), host);

      expect(status).toHaveBeenCalledWith(400);
      expect(json).toHaveBeenCalledWith({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu đầu vào không hợp lệ',
        details: [{ field: 'unknown', message: 'email không hợp lệ' }],
      });
    });
  });

  describe('Pagination utilities', () => {
    it('creates paginated result with defaults and clamps limit to max 100', () => {
      const dto = new PaginationQueryDto();
      expect(dto.page).toBe(1);
      expect(dto.limit).toBe(20);

      const res = createPaginatedResult(['a', 'b'], 2, 1, 500);
      expect(res).toEqual({
        items: ['a', 'b'],
        total: 2,
        page: 1,
        limit: 100,
      });
    });
  });

  describe('Guards (JwtAuthGuard, RolesGuard, InternalKeyGuard)', () => {
    const secret = 'unit_test_jwt_secret_key';
    const jwtService = new JwtService({ secret });

    beforeEach(() => {
      process.env.JWT_ACCESS_SECRET = secret;
      process.env.INTERNAL_API_KEY = 'unit_test_internal_key';
    });

    function createExecutionContext(req: Record<string, any>): ExecutionContext {
      return {
        getHandler: () => ({}),
        getClass: () => ({}),
        switchToHttp: () => ({
          getRequest: () => req,
        }),
      } as unknown as ExecutionContext;
    }

    it('JwtAuthGuard allows @Public() routes without token', () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockImplementation((key: string) => key === 'isPublic'),
      } as unknown as Reflector;
      const guard = new JwtAuthGuard(reflector, jwtService);
      const ctx = createExecutionContext({ headers: {}, path: '/services' });

      expect(guard.canActivate(ctx)).toBe(true);
    });

    it('JwtAuthGuard rejects protected route without token (401)', () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue(false),
      } as unknown as Reflector;
      const guard = new JwtAuthGuard(reflector, jwtService);
      const ctx = createExecutionContext({ headers: {}, path: '/users/me' });

      expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
    });

    it('JwtAuthGuard verifies valid Bearer token and populates req.user', () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue(false),
      } as unknown as Reflector;
      const guard = new JwtAuthGuard(reflector, jwtService);
      const token = jwtService.sign({ sub: 'user-1', role: Role.CUSTOMER });
      const req: Record<string, any> = {
        headers: { authorization: `Bearer ${token}` },
        path: '/users/me',
      };
      const ctx = createExecutionContext(req);

      expect(guard.canActivate(ctx)).toBe(true);
      expect(req.user).toMatchObject({ sub: 'user-1', role: Role.CUSTOMER });
    });

    it('RolesGuard enforces required role and rejects unauthorized roles (403)', () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockImplementation((key: string) => {
          if (key === 'roles') return [Role.ADMIN];
          return false;
        }),
      } as unknown as Reflector;
      const guard = new RolesGuard(reflector);

      const customerCtx = createExecutionContext({
        user: { sub: 'u1', role: Role.CUSTOMER },
      });
      expect(() => guard.canActivate(customerCtx)).toThrow(ForbiddenException);

      const adminCtx = createExecutionContext({
        user: { sub: 'u2', role: Role.ADMIN },
      });
      expect(guard.canActivate(adminCtx)).toBe(true);
    });

    it('InternalKeyGuard validates x-internal-key header', () => {
      const guard = new InternalKeyGuard();

      const invalidCtx = createExecutionContext({
        headers: { 'x-internal-key': 'wrong' },
      });
      expect(() => guard.canActivate(invalidCtx)).toThrow(UnauthorizedException);

      const validCtx = createExecutionContext({
        headers: { 'x-internal-key': 'unit_test_internal_key' },
      });
      expect(guard.canActivate(validCtx)).toBe(true);
    });
  });

  describe('RedactingLogger utility', () => {
    it('redacts passwords, tokens, and medical symptom fields', () => {
      const input = {
        email: 'user@example.com',
        password: 'secretPassword',
        symptom_note: 'Đau đầu, sốt cao',
        underlying_conditions: 'Tiểu đường',
      };
      expect(redactSensitiveData(input)).toEqual({
        email: 'user@example.com',
        password: '[REDACTED]',
        symptom_note: '[REDACTED]',
        underlying_conditions: '[REDACTED]',
      });
    });
  });

  describe('eKYC service contracts', () => {
    it('registers ekyc-service port, database schema, gateway prefix, and EkycStatus enum', () => {
      expect(SERVICE_NAMES.EKYC).toBe('ekyc-service');
      expect(SERVICE_PORTS[SERVICE_NAMES.EKYC]).toBe(3009);
      expect(SERVICE_SCHEMAS[SERVICE_NAMES.EKYC]).toBe('ekyc_db');
      expect(GATEWAY_ROUTE_PREFIXES['/ekyc']).toBe(SERVICE_NAMES.EKYC);
      expect(EkycStatus.PENDING).toBe('PENDING');
      expect(EkycStatus.VERIFIED).toBe('VERIFIED');
      expect(EkycStatus.REJECTED).toBe('REJECTED');
    });
  });
});
