import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AllExceptionsFilter, createValidationPipe } from '@app/common';
import { AppModule } from '../src/app.module';

describe('Payment Service Smoke Tests', () => {
  let app: INestApplication;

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

  it('GET /health returns 200', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body.service).toBe('payment-service');
    expect(res.body.components.postgres).toBeDefined();
  });

  it('POST /payments/webhook/vnpay (public) returns 501', async () => {
    await request(app.getHttpServer())
      .post('/payments/webhook/vnpay')
      .send({ vnp_TxnRef: '123' })
      .expect(501);
  });

  it('POST /internal/payments requires x-internal-key', async () => {
    await request(app.getHttpServer())
      .post('/internal/payments')
      .send({ bookingId: 'b1', customerId: 'c1', amount: 100000 })
      .expect(401);

    await request(app.getHttpServer())
      .post('/internal/payments')
      .set('x-internal-key', 'test_internal_key')
      .send({ bookingId: 'b1', customerId: 'c1', amount: 100000 })
      .expect(501);
  });
});
