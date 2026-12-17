import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { AllExceptionsFilter, createValidationPipe } from '@app/common';
import { Role } from '@app/contracts';
import { AppModule } from '../src/app.module';

describe('Notification Service Smoke Tests', () => {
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

  it('GET /health returns 200', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body.service).toBe('notification-service');
    expect(res.body.components.postgres).toBeDefined();
  });

  it('POST /internal/notifications creates notification and GET/PATCH work for owner only', async () => {
    const customerId = uuidv4();
    const otherUserId = uuidv4();
    const customerToken = jwtService.sign({ sub: customerId, role: Role.CUSTOMER });
    const otherToken = jwtService.sign({ sub: otherUserId, role: Role.CUSTOMER });

    await request(app.getHttpServer())
      .post('/internal/notifications')
      .send({
        userId: customerId,
        channel: 'IN_APP',
        type: 'BOOKING_INVITE',
      })
      .expect(401);

    const created = await request(app.getHttpServer())
      .post('/internal/notifications')
      .set('x-internal-key', 'test_internal_key')
      .send({
        userId: customerId,
        channel: 'IN_APP',
        type: 'BOOKING_ACCEPTED',
        payload: {
          bookingId: uuidv4(),
          caregiver: {
            fullName: 'Nguyễn Văn A',
            phone: '0901234567',
            major: 'NURSE',
            department: 'Nội tổng quát',
            experienceYears: 5,
            ratingAvg: 4.8,
          },
        },
      })
      .expect(201);

    expect(created.body.id).toBeDefined();
    expect(created.body.title).toBe('Đã có nhân viên nhận ca chăm sóc');
    expect(created.body.body).toContain('Nguyễn Văn A');
    expect(created.body.body).toContain('0901234567');
    expect(created.body.isRead).toBe(false);

    const listRes = await request(app.getHttpServer())
      .get('/notifications/me?isRead=false')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);

    expect(listRes.body.unreadCount).toBe(1);
    expect(listRes.body.items[0].id).toBe(created.body.id);

    // Another user must be forbidden from marking this notification read
    await request(app.getHttpServer())
      .patch(`/notifications/${created.body.id}/read`)
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(403);

    const readRes = await request(app.getHttpServer())
      .patch(`/notifications/${created.body.id}/read`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);

    expect(readRes.body.isRead).toBe(true);
    expect(readRes.body.readAt).toBeTruthy();
  });
});
