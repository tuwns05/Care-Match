import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AllExceptionsFilter, createValidationPipe } from '@app/common';
import { Role } from '@app/contracts';
import { AppModule } from '../src/app.module';

describe('Auth Service Smoke Tests', () => {
  let app: INestApplication;
  const jwtSecret = process.env.JWT_ACCESS_SECRET || 'dev_jwt_access_secret_change_in_prod';
  const jwtService = new JwtService({ secret: jwtSecret });

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(createValidationPipe());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('GET /health returns 200 with postgres and redis status', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body.service).toBe('auth-service');
    expect(res.body.components.postgres).toBeDefined();
    expect(res.body.components.redis).toBeDefined();
  });

  it('POST /auth/login with unknown user returns 401 INVALID_CREDENTIALS', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ emailOrPhone: 'nonexistent@example.com', password: 'Password@123' })
      .expect(401);

    expect(res.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('GET /users requires ADMIN role (returns 401 without token, 403 for CUSTOMER, 200 for ADMIN)', async () => {
    await request(app.getHttpServer()).get('/users').expect(401);

    const customerToken = jwtService.sign({ sub: 'u1', role: Role.CUSTOMER });
    await request(app.getHttpServer())
      .get('/users')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);

    const adminToken = jwtService.sign({ sub: 'u2', role: Role.ADMIN });
    const res = await request(app.getHttpServer())
      .get('/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(Array.isArray(res.body.items)).toBe(true);
  });
});
