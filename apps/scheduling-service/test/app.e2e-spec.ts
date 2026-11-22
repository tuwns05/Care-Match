import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AllExceptionsFilter, createValidationPipe } from '@app/common';
import { AppModule } from '../src/app.module';

describe('Scheduling Service Smoke Tests', () => {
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
    expect(res.body.service).toBe('scheduling-service');
    expect(res.body.components.postgres).toBeDefined();
    expect(res.body.components.redis).toBeDefined();
  });

  it('POST /internal/schedules/hold requires x-internal-key', async () => {
    await request(app.getHttpServer())
      .post('/internal/schedules/hold')
      .send({
        bookingId: 'b1',
        caregiverId: 'c1',
        startTime: '2026-01-15T08:00:00.000Z',
        endTime: '2026-01-15T12:00:00.000Z',
      })
      .expect(401);

    await request(app.getHttpServer())
      .post('/internal/schedules/hold')
      .set('x-internal-key', 'test_internal_key')
      .send({
        bookingId: 'b1',
        caregiverId: 'c1',
        startTime: '2026-01-15T08:00:00.000Z',
        endTime: '2026-01-15T12:00:00.000Z',
      })
      .expect(501);
  });
});
