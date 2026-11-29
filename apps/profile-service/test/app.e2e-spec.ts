import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AllExceptionsFilter, createValidationPipe } from '@app/common';
import { AppModule } from '../src/app.module';

describe('Profile Service Smoke Tests', () => {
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
    expect(res.body.service).toBe('profile-service');
    expect(res.body.components.postgres).toBeDefined();
  });

  it('GET /caregivers (public) returns 200 paginated list', async () => {
    const res = await request(app.getHttpServer()).get('/caregivers').expect(200);
    expect(Array.isArray(res.body.items)).toBe(true);
  });

  it('GET /internal/caregivers/index-feed requires x-internal-key header', async () => {
    await request(app.getHttpServer()).get('/internal/caregivers/index-feed').expect(401);

    const res = await request(app.getHttpServer())
      .get('/internal/caregivers/index-feed')
      .set('x-internal-key', 'test_internal_key')
      .expect(200);
    expect(Array.isArray(res.body.items)).toBe(true);
  });
});
