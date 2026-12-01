import * as http from 'http';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AllExceptionsFilter, createValidationPipe } from '@app/common';
import { Role } from '@app/contracts';
import { AppModule } from '../src/app.module';

describe('API Gateway Smoke & Routing Tests', () => {
  let app: INestApplication;
  const jwtSecret = 'test_gateway_jwt_secret';
  const jwtService = new JwtService({ secret: jwtSecret });

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = jwtSecret;
    process.env.CATALOG_SERVICE_URL = 'http://127.0.0.1:59999'; // unreachable port by default
    process.env.EKYC_SERVICE_URL = 'http://127.0.0.1:59998';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(createValidationPipe());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health returns 200 OK', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('api-gateway');
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('blocks /api/v1/internal/* routes with 403 INTERNAL_ROUTE_BLOCKED', async () => {
    const token = jwtService.sign({ sub: 'u1', role: Role.ADMIN });
    const res = await request(app.getHttpServer())
      .get('/api/v1/internal/caregivers/index-feed')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);

    expect(res.body).toMatchObject({
      statusCode: 403,
      code: 'INTERNAL_ROUTE_BLOCKED',
    });
  });

  it('rejects non-public routes without JWT with 401 UNAUTHORIZED', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/users/me').expect(401);
    expect(res.body).toMatchObject({
      statusCode: 401,
      code: 'UNAUTHORIZED',
    });
  });

  it('returns 503 SERVICE_UNAVAILABLE when target downstream service is down', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/services').expect(503);
    expect(res.body).toMatchObject({
      statusCode: 503,
      code: 'SERVICE_UNAVAILABLE',
    });
  });

  it('forwards /api/v1/<prefix> to the target service when available', async () => {
    const mockServer = http.createServer((req, res) => {
      res.writeHead(501, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          statusCode: 501,
          code: 'NOT_IMPLEMENTED',
          message: 'Chức năng chưa được cài đặt',
          details: [],
          forwardedPath: req.url,
        }),
      );
    });

    await new Promise<void>((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
    const addr = mockServer.address() as { port: number };
    process.env.CATALOG_SERVICE_URL = `http://127.0.0.1:${addr.port}`;

    try {
      const res = await request(app.getHttpServer()).get('/api/v1/services?page=1').expect(501);
      expect(res.body.code).toBe('NOT_IMPLEMENTED');
      expect(res.body.forwardedPath).toBe('/services?page=1');
    } finally {
      await new Promise<void>((resolve) => mockServer.close(() => resolve()));
    }
  });

  it('requires JWT for /api/v1/ekyc/me and forwards authenticated requests to ekyc-service', async () => {
    await request(app.getHttpServer()).get('/api/v1/ekyc/me').expect(401);

    const mockServer = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'UNVERIFIED', forwardedPath: req.url }));
    });

    await new Promise<void>((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
    const addr = mockServer.address() as { port: number };
    process.env.EKYC_SERVICE_URL = `http://127.0.0.1:${addr.port}`;

    try {
      const token = jwtService.sign({ sub: 'cg-1', role: Role.CAREGIVER });
      const res = await request(app.getHttpServer())
        .get('/api/v1/ekyc/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body.status).toBe('UNVERIFIED');
      expect(res.body.forwardedPath).toBe('/ekyc/me');
    } finally {
      await new Promise<void>((resolve) => mockServer.close(() => resolve()));
    }
  });
});
