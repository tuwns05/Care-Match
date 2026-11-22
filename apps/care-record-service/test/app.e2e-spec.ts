import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AllExceptionsFilter, createValidationPipe } from '@app/common';
import { Role } from '@app/contracts';
import { AppModule } from '../src/app.module';

describe('Care Record Service Smoke Tests', () => {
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

  it('GET /health returns 200', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body.service).toBe('care-record-service');
    expect(res.body.components.postgres).toBeDefined();
  });

  it('GET /care-records?bookingId=b1 returns 501 for authenticated CUSTOMER', async () => {
    const token = jwtService.sign({ sub: 'u1', role: Role.CUSTOMER });
    const res = await request(app.getHttpServer())
      .get('/care-records?bookingId=b1')
      .set('Authorization', `Bearer ${token}`)
      .expect(501);
    expect(res.body.code).toBe('NOT_IMPLEMENTED');
  });
});
