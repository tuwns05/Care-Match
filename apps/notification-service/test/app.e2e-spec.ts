import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AllExceptionsFilter, createValidationPipe } from '@app/common';
import { AppModule } from '../src/app.module';

describe('Notification Service Smoke Tests', () => {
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
    expect(res.body.service).toBe('notification-service');
    expect(res.body.components.postgres).toBeDefined();
  });

  it('POST /internal/notifications requires x-internal-key', async () => {
    await request(app.getHttpServer())
      .post('/internal/notifications')
      .send({
        userId: 'u1',
        channel: 'IN_APP',
        type: 'BOOKING_INVITE',
        title: 'Title',
        body: 'Body',
      })
      .expect(401);

    await request(app.getHttpServer())
      .post('/internal/notifications')
      .set('x-internal-key', 'test_internal_key')
      .send({
        userId: 'u1',
        channel: 'IN_APP',
        type: 'BOOKING_INVITE',
        title: 'Title',
        body: 'Body',
      })
      .expect(501);
  });
});
