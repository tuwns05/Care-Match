import { randomUUID } from 'crypto';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as QRCode from 'qrcode';
import sharp from 'sharp';
import request from 'supertest';
import { In, Repository } from 'typeorm';
import { AllExceptionsFilter, createValidationPipe } from '@app/common';
import { EkycStatus, Role } from '@app/contracts';
import { AppModule } from '../src/app.module';
import { EkycVerificationEntity } from '../src/modules/ekyc/entities/ekyc-verification.entity';
import {
  FaceMatchService,
  type FaceMatchResult,
} from '../src/modules/ekyc/providers/face-match.service';

import { LivenessService } from '../src/modules/ekyc/liveness.service';

async function makeSyntheticPngDataUrl(r: number, g: number, b: number): Promise<string> {
  const buf = await sharp({
    create: {
      width: 320,
      height: 200,
      channels: 3,
      background: { r, g, b },
    },
  })
    .png()
    .toBuffer();
  return `data:image/png;base64,${buf.toString('base64')}`;
}

async function makeQrCccdPngDataUrl(qrText: string): Promise<string> {
  const buf = await QRCode.toBuffer(qrText, { width: 300, margin: 2 });
  return `data:image/png;base64,${buf.toString('base64')}`;
}

function makeTinyImageDataUrl(): string {
  const payload = Buffer.from('tiny').toString('base64');
  return `data:image/png;base64,${payload}`;
}

describe('eKYC Service E2E Tests', () => {
  let app: INestApplication;
  let ekycRepo: Repository<EkycVerificationEntity>;
  const createdUserIds: string[] = [];
  const jwtSecret = process.env.JWT_ACCESS_SECRET || 'dev_jwt_access_secret_change_in_prod';
  const jwtService = new JwtService({ secret: jwtSecret });

  let qrFrontImage = '';
  let blankFrontImage = '';
  let backImage = '';
  let selfieImage = '';
  let mockFaceMatchOutcome: FaceMatchResult = {
    frontFaceDetected: true,
    selfieFaceDetected: true,
    distance: 0.32,
    similarityScore: 0.8,
    outcome: 'MATCH',
    reason: null,
  };

  beforeAll(async () => {
    qrFrontImage = await makeQrCccdPngDataUrl(
      '079095001234|025123456|Nguyễn Văn A|12051995|Nam|123 Lê Lợi, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh|10052021',
    );
    blankFrontImage = await makeSyntheticPngDataUrl(220, 230, 240);
    backImage = await makeSyntheticPngDataUrl(200, 210, 220);
    selfieImage = await makeSyntheticPngDataUrl(180, 190, 200);

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(LivenessService)
      .useValue({ consume: jest.fn().mockResolvedValue({ score: 0.92, challenges: ['passive'] }) })
      .overrideProvider(FaceMatchService)
      .useValue({
        compareFaces: jest.fn(async () => mockFaceMatchOutcome),
      })
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(createValidationPipe());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
    ekycRepo = moduleFixture.get<Repository<EkycVerificationEntity>>(
      getRepositoryToken(EkycVerificationEntity),
    );
  }, 30000);

  afterAll(async () => {
    if (ekycRepo && createdUserIds.length > 0) {
      await ekycRepo.delete({ userId: In(createdUserIds) });
    }
    if (app) {
      await app.close();
    }
  });

  it('GET /health returns 200 with postgres status', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body.service).toBe('ekyc-service');
    expect(res.body.components.postgres).toBeDefined();
    expect(res.body.components.postgres.status).toBe('up');
  });

  it('enforces CAREGIVER and ADMIN role boundaries across endpoints', async () => {
    await request(app.getHttpServer()).get('/ekyc/me').expect(401);

    const customerToken = jwtService.sign({ sub: randomUUID(), role: Role.CUSTOMER });
    await request(app.getHttpServer())
      .get('/ekyc/me')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .post('/ekyc/ocr')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ frontImage: qrFrontImage, backImage })
      .expect(403);

    const caregiverToken = jwtService.sign({ sub: randomUUID(), role: Role.CAREGIVER });
    await request(app.getHttpServer())
      .get('/ekyc/admin')
      .set('Authorization', `Bearer ${caregiverToken}`)
      .expect(403);
  });

  it('POST /ekyc/ocr extracts 6 CCCD fields from QR-embedded front image', async () => {
    const caregiverToken = jwtService.sign({ sub: randomUUID(), role: Role.CAREGIVER });
    const res = await request(app.getHttpServer())
      .post('/ekyc/ocr')
      .set('Authorization', `Bearer ${caregiverToken}`)
      .send({ frontImage: qrFrontImage, backImage })
      .expect(201);

    expect(res.body.idNumber).toBe('079095001234');
    expect(res.body.fullName).toBe('Nguyễn Văn A');
    expect(res.body.dateOfBirth).toBe('1995-05-12');
    expect(res.body.address).toBe('123 Lê Lợi, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh');
    expect(res.body.issueDate).toBe('2021-05-10');
    expect(res.body.issuePlace).toContain('Cảnh sát');
  }, 30000);

  it('auto-approves clean CAREGIVER submission matching OCR and server proof', async () => {
    const caregiverId = randomUUID();
    createdUserIds.push(caregiverId);
    const caregiverToken = jwtService.sign({ sub: caregiverId, role: Role.CAREGIVER });

    const initial = await request(app.getHttpServer())
      .get('/ekyc/me')
      .set('Authorization', `Bearer ${caregiverToken}`)
      .expect(200);
    expect(initial.body.status).toBe('UNVERIFIED');

    // Invalid CCCD format -> 400
    await request(app.getHttpServer())
      .post('/ekyc/verify')
      .set('Authorization', `Bearer ${caregiverToken}`)
      .send({
        idNumber: '123',
        fullName: 'Nguyễn Văn A',
        dateOfBirth: '1995-05-12',
        address: '123 Lê Lợi, Quận 1, TP.HCM',
        issueDate: '2021-05-10',
        issuePlace: 'Cục Cảnh sát QLHC về TTXH',
        frontImage: qrFrontImage,
        backImage,
        selfieImage,
        livenessProof: randomUUID(),
      })
      .expect(400);

    // Tiny image -> REJECTED
    const rejectedRes = await request(app.getHttpServer())
      .post('/ekyc/verify')
      .set('Authorization', `Bearer ${caregiverToken}`)
      .send({
        idNumber: '079095001234',
        fullName: 'Nguyễn Văn A',
        dateOfBirth: '1995-05-12',
        address: '123 Lê Lợi, Quận 1, TP.HCM',
        issueDate: '2021-05-10',
        issuePlace: 'Cục Cảnh sát QLHC về TTXH',
        frontImage: makeTinyImageDataUrl(),
        backImage,
        selfieImage,
        livenessProof: randomUUID(),
      })
      .expect(201);
    expect(rejectedRes.body.status).toBe(EkycStatus.REJECTED);
    expect(rejectedRes.body.failureReason).toBeTruthy();

    // Clean submission matching QR/OCR + server proof + matching face -> auto VERIFIED
    mockFaceMatchOutcome = {
      frontFaceDetected: true,
      selfieFaceDetected: true,
      distance: 0.32,
      similarityScore: 0.8,
      outcome: 'MATCH',
      reason: null,
    };
    const verifiedRes = await request(app.getHttpServer())
      .post('/ekyc/verify')
      .set('Authorization', `Bearer ${caregiverToken}`)
      .send({
        idNumber: '079095001234',
        fullName: 'Nguyễn Văn A',
        dateOfBirth: '1995-05-12',
        address: '123 Lê Lợi, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh',
        issueDate: '2021-05-10',
        issuePlace: 'Cục Cảnh sát QLHC về TTXH',
        frontImage: qrFrontImage,
        backImage,
        selfieImage,
        livenessProof: randomUUID(),
      })
      .expect(201);

    expect(verifiedRes.body.status).toBe(EkycStatus.VERIFIED);
    expect(verifiedRes.body.verifiedAt).toBeTruthy();
    expect(verifiedRes.body.livenessChallenges).toEqual(['passive']);

    const after = await request(app.getHttpServer())
      .get('/ekyc/me')
      .set('Authorization', `Bearer ${caregiverToken}`)
      .expect(200);
    expect(after.body.status).toBe(EkycStatus.VERIFIED);
    expect(after.body.address).toBe('123 Lê Lợi, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh');
    expect(after.body.frontImage).toBeUndefined();
  }, 30000);

  it('rejects discrepant or unreadable submission immediately without PENDING and lets resubmission auto-verify', async () => {
    const caregiverId = randomUUID();
    createdUserIds.push(caregiverId);
    const caregiverToken = jwtService.sign({ sub: caregiverId, role: Role.CAREGIVER });

    // Case 1: Image has no readable QR/OCR text -> immediately REJECTED (never PENDING)
    const rejectedRes = await request(app.getHttpServer())
      .post('/ekyc/verify')
      .set('Authorization', `Bearer ${caregiverToken}`)
      .send({
        idNumber: '079095009999',
        fullName: 'Trần Thị B',
        dateOfBirth: '1992-08-20',
        address: '45 Nguyễn Huệ, Quận 1, TP.HCM',
        issueDate: '2022-01-15',
        issuePlace: 'Cục Cảnh sát QLHC về TTXH',
        frontImage: blankFrontImage,
        backImage,
        selfieImage,
        livenessProof: randomUUID(),
      })
      .expect(201);

    expect(rejectedRes.body.status).toBe(EkycStatus.REJECTED);
    expect(rejectedRes.body.failureReason).toBeTruthy();
    expect(rejectedRes.body.reviewReason).toBeNull();

    // Case 2: Resubmitting a valid CCCD matching QR/OCR transitions straight to VERIFIED
    const verifiedRes = await request(app.getHttpServer())
      .post('/ekyc/verify')
      .set('Authorization', `Bearer ${caregiverToken}`)
      .send({
        idNumber: '079095001234',
        fullName: 'Nguyễn Văn A',
        dateOfBirth: '1995-05-12',
        address: '123 Lê Lợi, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh',
        issueDate: '2021-05-10',
        issuePlace: 'Cục Cảnh sát QLHC về TTXH',
        frontImage: qrFrontImage,
        backImage,
        selfieImage,
        livenessProof: randomUUID(),
      })
      .expect(201);

    expect(verifiedRes.body.status).toBe(EkycStatus.VERIFIED);
    expect(verifiedRes.body.verifiedAt).toBeTruthy();
  }, 30000);

  it('rejects submission when CCCD face and selfie belong to different people (MISMATCH)', async () => {
    const caregiverId = randomUUID();
    createdUserIds.push(caregiverId);
    const caregiverToken = jwtService.sign({ sub: caregiverId, role: Role.CAREGIVER });
    mockFaceMatchOutcome = {
      frontFaceDetected: true,
      selfieFaceDetected: true,
      distance: 0.78,
      similarityScore: 0.26,
      outcome: 'MISMATCH',
      reason: 'Khuôn mặt trên ảnh chân dung không khớp với ảnh trên CCCD (độ khớp 26%)',
    };

    try {
      const res = await request(app.getHttpServer())
        .post('/ekyc/verify')
        .set('Authorization', `Bearer ${caregiverToken}`)
        .send({
          idNumber: '079095001234',
          fullName: 'Nguyễn Văn A',
          dateOfBirth: '1995-05-12',
          address: '123 Lê Lợi, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh',
          issueDate: '2021-05-10',
          issuePlace: 'Cục trưởng Cục Cảnh sát QLHC về TTXH',
          frontImage: qrFrontImage,
          backImage,
          selfieImage,
          livenessProof: randomUUID(),
        })
        .expect(201);

      expect(res.body.status).toBe(EkycStatus.REJECTED);
      expect(res.body.faceMatchScore).toBe(0.26);
      expect(res.body.failureReason).toContain('không khớp');

      const adminToken = jwtService.sign({ sub: randomUUID(), role: Role.ADMIN });
      // CAREGIVER cannot delete
      await request(app.getHttpServer())
        .delete(`/ekyc/admin/${res.body.id}`)
        .set('Authorization', `Bearer ${caregiverToken}`)
        .expect(403);

      // ADMIN deletes REJECTED record -> 200 and removed from DB
      const delRes = await request(app.getHttpServer())
        .delete(`/ekyc/admin/${res.body.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(delRes.body).toEqual({ deleted: true, id: res.body.id });

      const afterList = await request(app.getHttpServer())
        .get('/ekyc/admin')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(afterList.body.some((item: { id: string }) => item.id === res.body.id)).toBe(false);
    } finally {
      mockFaceMatchOutcome = {
        frontFaceDetected: true,
        selfieFaceDetected: true,
        distance: 0.32,
        similarityScore: 0.8,
        outcome: 'MATCH',
        reason: null,
      };
    }
  }, 30000);
});
