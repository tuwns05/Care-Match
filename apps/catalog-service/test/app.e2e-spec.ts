import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AllExceptionsFilter, createValidationPipe } from '@app/common';
import { AppModule } from '../src/app.module';

describe('Catalog Service Smoke Tests', () => {
  let app: INestApplication;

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

  it('GET /health returns 200', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body.service).toBe('catalog-service');
    expect(res.body.components.postgres).toBeDefined();
  });

  it('GET /services (public) returns 200 paginated list', async () => {
    const res = await request(app.getHttpServer()).get('/services').expect(200);
    expect(Array.isArray(res.body.items)).toBe(true);
  });

  it('POST /services without JWT returns 401 UNAUTHORIZED', async () => {
    await request(app.getHttpServer()).post('/services').send({}).expect(401);
  });
});
