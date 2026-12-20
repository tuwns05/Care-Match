import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { Repository } from 'typeorm';
import { AllExceptionsFilter, createValidationPipe } from '@app/common';
import { Role } from '@app/contracts';
import { AppModule } from '../src/app.module';
import { PaymentEntity } from '../src/modules/payments/entities/payment.entity';
import { WalletTransactionEntity } from '../src/modules/wallet/entities/wallet-transaction.entity';
import { WalletEntity } from '../src/modules/wallet/entities/wallet.entity';
import { PLATFORM_ADMIN_WALLET_USER_ID } from '../src/modules/wallet/wallet.service';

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

  it('POST /payments/webhook/vnpay (public) returns 400', async () => {
    await request(app.getHttpServer())
      .post('/payments/webhook/vnpay')
      .send({ vnp_TxnRef: '123' })
      .expect(400);
  });

  it('POST /internal/payments requires x-internal-key', async () => {
    await request(app.getHttpServer())
      .post('/internal/payments')
      .send({ bookingId: 'b1', customerId: 'c1', amount: 100000 })
      .expect(401);

    await request(app.getHttpServer())
      .post('/internal/payments')
      .set('x-internal-key', 'test_internal_key')
      .send({
        bookingId: '00000000-0000-4000-8000-000000000001',
        customerId: '00000000-0000-4000-8000-000000000002',
        amount: 100000,
        provider: 'MOCK',
      })
      .expect(201);
  });

  it('POST /internal/wallet/booking-settlements requires x-internal-key and valid settlement data', async () => {
    await request(app.getHttpServer())
      .post('/internal/wallet/booking-settlements')
      .send({})
      .expect(401);

    await request(app.getHttpServer())
      .post('/internal/wallet/booking-settlements')
      .set('x-internal-key', 'test_internal_key')
      .send({})
      .expect(400);
  });

  it('settles a completed booking once with 85% to caregiver and 15% to platform', async () => {
    const bookingId = randomUUID();
    const caregiverId = randomUUID();
    const amount = 100001;
    const payoutReference = `BOOKING-PAYOUT-${bookingId}`;
    const platformReference = `PLATFORM-FEE-${bookingId}`;
    const paymentRepo = app.get<Repository<PaymentEntity>>(getRepositoryToken(PaymentEntity));
    const walletRepo = app.get<Repository<WalletEntity>>(getRepositoryToken(WalletEntity));
    const transactionRepo = app.get<Repository<WalletTransactionEntity>>(
      getRepositoryToken(WalletTransactionEntity),
    );
    const previousPlatformWallet = await walletRepo.findOne({
      where: { userId: PLATFORM_ADMIN_WALLET_USER_ID },
    });
    const previousPlatformBalance = previousPlatformWallet
      ? Number(previousPlatformWallet.balance)
      : 0;

    await paymentRepo.save(
      paymentRepo.create({
        bookingId,
        customerId: randomUUID(),
        amount: String(amount),
        provider: 'WALLET',
        transactionRef: `TEST-SETTLEMENT-${bookingId}`,
        paymentUrl: null,
        status: 'COMPLETED',
        providerPayload: null,
      }),
    );

    try {
      const requestSettlement = () =>
        request(app.getHttpServer())
          .post('/internal/wallet/booking-settlements')
          .set('x-internal-key', 'test_internal_key')
          .send({ bookingId, caregiverId, amount });
      const first = await requestSettlement().expect(201);
      expect(first.body).toMatchObject({
        bookingId,
        amount,
        caregiverAmount: 85000,
        platformAmount: 15001,
        alreadyProcessed: false,
      });

      const second = await requestSettlement().expect(201);
      expect(second.body.alreadyProcessed).toBe(true);

      const caregiverWallet = await walletRepo.findOne({ where: { userId: caregiverId } });
      const platformWallet = await walletRepo.findOne({
        where: { userId: PLATFORM_ADMIN_WALLET_USER_ID },
      });
      expect(Number(caregiverWallet?.balance)).toBe(85000);
      expect(Number(platformWallet?.balance)).toBe(previousPlatformBalance + 15001);
      const caregiverPayout = await transactionRepo.findOne({
        where: { reference: payoutReference },
      });
      expect(caregiverPayout?.description).toBe(`Thu nhập từ lịch khám ${bookingId}`);

      const adminToken = new JwtService({
        secret: process.env.JWT_ACCESS_SECRET || 'dev_jwt_access_secret_change_in_prod',
      }).sign({ sub: randomUUID(), role: Role.ADMIN });
      const adminWalletResponse = await request(app.getHttpServer())
        .get('/wallet/admin')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(adminWalletResponse.body.wallet.balance).toBe(previousPlatformBalance + 15001);
      expect(
        adminWalletResponse.body.transactions.items.some(
          (transaction: WalletTransactionEntity) => transaction.reference === platformReference,
        ),
      ).toBe(true);
    } finally {
      await transactionRepo.delete({ reference: payoutReference });
      await transactionRepo.delete({ reference: platformReference });
      await paymentRepo.delete({ bookingId });
      await walletRepo.delete({ userId: caregiverId });
      if (previousPlatformWallet) {
        previousPlatformWallet.balance = String(previousPlatformBalance);
        await walletRepo.save(previousPlatformWallet);
      } else {
        await walletRepo.delete({ userId: PLATFORM_ADMIN_WALLET_USER_ID });
      }
    }
  });
});
