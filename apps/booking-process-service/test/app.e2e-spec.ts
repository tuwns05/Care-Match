import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AllExceptionsFilter, createValidationPipe } from '@app/common';
import { Role } from '@app/contracts';
import { AppModule } from '../src/app.module';

describe('Booking Process Service Smoke Tests', () => {
  let app: INestApplication;
  const jwtSecret = process.env.JWT_ACCESS_SECRET || 'dev_jwt_access_secret_change_in_prod';
  const jwtService = new JwtService({ secret: jwtSecret });

  beforeAll(async () => {
    process.env.INTERNAL_API_KEY = 'test_internal_key';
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

  it('GET /health returns 200 and includes postgres, redis, qdrant, and embedding status', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body.service).toBe('booking-process-service');
    expect(res.body.components.postgres).toBeDefined();
    expect(res.body.components.redis).toBeDefined();
    expect(res.body.components.qdrant).toBeDefined();
    expect(res.body.components.embedding).toBeDefined();
  });

  it('GET /bookings/invitations/pending returns 501 for CAREGIVER', async () => {
    const caregiverToken = jwtService.sign({ sub: 'c1', role: Role.CAREGIVER });
    const res = await request(app.getHttpServer())
      .get('/bookings/invitations/pending')
      .set('Authorization', `Bearer ${caregiverToken}`)
      .expect(501);
    expect(res.body.code).toBe('NOT_IMPLEMENTED');
  });

  it('POST /internal/bookings/:id/payment-result requires x-internal-key', async () => {
    await request(app.getHttpServer())
      .post('/internal/bookings/b1/payment-result')
      .send({ status: 'PAID' })
      .expect(401);

    await request(app.getHttpServer())
      .post('/internal/bookings/b1/payment-result')
      .set('x-internal-key', 'test_internal_key')
      .send({ status: 'PAID' })
      .expect(501);
  });
});
