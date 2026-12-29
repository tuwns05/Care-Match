import { Repository } from 'typeorm';
import { PaymentEntity } from './entities/payment.entity';
import { PaymentsService } from './payments.service';
import { MockProvider } from './providers/mock.provider';
import { PayosProvider } from './providers/payos.provider';
import { WalletService } from '../wallet/wallet.service';

describe('PaymentsService (CASH)', () => {
  let paymentRepo: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let walletService: jest.Mocked<Pick<WalletService, 'payForBooking' | 'refundForBooking' | 'settleBooking'>>;
  let service: PaymentsService;

  beforeEach(() => {
    paymentRepo = {
      findOne: jest.fn(),
      create: jest.fn((input) => input as PaymentEntity),
      save: jest.fn(async (entity) => ({ id: 'pay-1', ...entity }) as PaymentEntity),
    };
    walletService = {
      payForBooking: jest.fn(),
      refundForBooking: jest.fn(),
      settleBooking: jest.fn(),
    };
    service = new PaymentsService(
      paymentRepo as unknown as Repository<PaymentEntity>,
      {} as PayosProvider,
      {} as MockProvider,
      walletService as unknown as WalletService,
    );
  });

  it('records a COMPLETED CASH payment without touching wallets', async () => {
    paymentRepo.findOne.mockResolvedValue(null);

    const result = await service.createPayment({
      bookingId: 'booking-1',
      customerId: 'customer-1',
      amount: 300000,
      provider: 'CASH',
    });

    expect(paymentRepo.findOne).toHaveBeenCalledWith({
      where: { transactionRef: 'CASH-booking-1' },
    });
    expect(paymentRepo.create).toHaveBeenCalledWith({
      bookingId: 'booking-1',
      customerId: 'customer-1',
      amount: '300000',
      provider: 'CASH',
      transactionRef: 'CASH-booking-1',
      paymentUrl: null,
      status: 'COMPLETED',
      providerPayload: { collectedOnSite: true },
    });
    expect(paymentRepo.save).toHaveBeenCalledTimes(1);
    expect(walletService.payForBooking).not.toHaveBeenCalled();
    expect(walletService.settleBooking).not.toHaveBeenCalled();
    expect(result).toMatchObject({ provider: 'CASH', status: 'COMPLETED', amount: '300000' });
  });

  it('returns existing CASH payment idempotently on retry', async () => {
    const existing = {
      id: 'pay-existing',
      bookingId: 'booking-1',
      customerId: 'customer-1',
      amount: '300000',
      provider: 'CASH',
      transactionRef: 'CASH-booking-1',
      status: 'COMPLETED',
    } as PaymentEntity;
    paymentRepo.findOne.mockResolvedValue(existing);

    const result = await service.createPayment({
      bookingId: 'booking-1',
      customerId: 'customer-1',
      amount: 300000,
      provider: 'CASH',
    });

    expect(result).toBe(existing);
    expect(paymentRepo.save).not.toHaveBeenCalled();
    expect(walletService.payForBooking).not.toHaveBeenCalled();
  });
});
