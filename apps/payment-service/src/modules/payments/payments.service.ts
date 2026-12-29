import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { AppException } from '@app/common';
import {
  BookingFundsDto,
  CreateInternalPaymentDto,
  RefundInternalPaymentDto,
} from './dto/payments.dto';
import { PaymentEntity } from './entities/payment.entity';
import { PayosProvider } from './providers/payos.provider';
import { MockProvider } from './providers/mock.provider';
import { WalletService } from '../wallet/wallet.service';
import { BookingSettlementDto } from '../wallet/dto/booking-settlement.dto';

@Injectable()
export class PaymentsService {
  constructor(
    @InjectRepository(PaymentEntity)
    private readonly paymentRepo: Repository<PaymentEntity>,
    private readonly payosProvider: PayosProvider,
    private readonly mockProvider: MockProvider,
    private readonly walletService: WalletService,
  ) {}

  bookingFunds(dto: BookingFundsDto) {
    return this.walletService.bookingFunds(dto);
  }

  async createPayment(dto: CreateInternalPaymentDto) {
    const provider = (dto.provider || 'PAYOS').toUpperCase();
    if (provider === 'WALLET') {
      return this.walletService.payForBooking(dto.customerId, dto.bookingId, dto.amount);
    }
    if (provider === 'CASH') {
      const transactionRef = `CASH-${dto.bookingId}`;
      const existing = await this.paymentRepo.findOne({ where: { transactionRef } });
      if (existing) {
        return existing;
      }
      const payment = this.paymentRepo.create({
        bookingId: dto.bookingId,
        customerId: dto.customerId,
        amount: String(dto.amount),
        provider: 'CASH',
        transactionRef,
        paymentUrl: null,
        status: 'COMPLETED',
        providerPayload: { collectedOnSite: true },
      });
      return this.paymentRepo.save(payment);
    }
    if (provider === 'MOCK') {
      const result = await this.mockProvider.createPaymentUrl({
        bookingId: dto.bookingId,
        amount: dto.amount,
      });
      const payment = this.paymentRepo.create({
        bookingId: dto.bookingId,
        customerId: dto.customerId,
        amount: String(dto.amount),
        provider,
        transactionRef: result.transactionRef,
        paymentUrl: result.paymentUrl,
        status: 'PENDING',
      });
      return this.paymentRepo.save(payment);
    }
    if (provider === 'PAYOS') {
      const orderCode = Number(`${Date.now()}${Math.floor(Math.random() * 100)}`);
      const transactionRef = `PAY-${orderCode}`;
      const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
      const result = await this.payosProvider.createDeposit({
        orderCode,
        amount: dto.amount,
        description: 'Thanh toan don Care Match',
        returnUrl: `${frontendUrl}/wallet?payment=success&orderCode=${orderCode}`,
        cancelUrl: `${frontendUrl}/wallet?payment=cancelled&orderCode=${orderCode}`,
      });
      const payment = this.paymentRepo.create({
        bookingId: dto.bookingId,
        customerId: dto.customerId,
        amount: String(dto.amount),
        provider,
        transactionRef,
        paymentUrl: result.checkoutUrl,
        status: 'PENDING',
        providerPayload: { orderCode, paymentLinkId: result.paymentLinkId, qrCode: result.qrCode },
      });
      return this.paymentRepo.save(payment);
    }
    throw new AppException(
      HttpStatus.BAD_REQUEST,
      'PAYMENT_PROVIDER_NOT_SUPPORTED',
      `Nhà cung cấp thanh toán ${provider} chưa được hỗ trợ`,
    );
  }

  async handleWebhook(provider: string, payload: Record<string, unknown>) {
    const normalized = provider.toUpperCase();
    if (normalized !== 'PAYOS') {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'WEBHOOK_PROVIDER_NOT_SUPPORTED',
        `Webhook ${normalized} chưa được hỗ trợ`,
      );
    }
    const result = this.payosProvider.verifyWebhook(payload);
    if (!result.isValid || !result.orderCode) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_PAYOS_SIGNATURE',
        'Webhook PayOS không hợp lệ',
      );
    }
    const transactionRef = `PAY-${result.orderCode}`;
    const payment = await this.paymentRepo.findOne({ where: { transactionRef } });
    if (!payment) return { received: true, processed: false };
    if (payment.status === 'COMPLETED')
      return { received: true, processed: false, reason: 'ALREADY_PROCESSED' };
    if (!result.isSuccess) {
      payment.status = 'FAILED';
      payment.providerPayload = { ...payment.providerPayload, webhook: payload };
      await this.paymentRepo.save(payment);
      return { received: true, processed: true };
    }
    if (Number(payment.amount) !== result.amount) {
      payment.status = 'FAILED';
      payment.providerPayload = {
        ...payment.providerPayload,
        webhook: payload,
        amountMismatch: true,
      };
      await this.paymentRepo.save(payment);
      return { received: true, processed: false, reason: 'AMOUNT_MISMATCH' };
    }
    payment.status = 'COMPLETED';
    payment.providerPayload = { ...payment.providerPayload, webhook: payload };
    await this.paymentRepo.save(payment);
    return { received: true, processed: true };
  }

  async refundPayment(dto: RefundInternalPaymentDto) {
    const payment = await this.paymentRepo.findOne({
      where: { bookingId: dto.bookingId, status: 'COMPLETED' },
      order: { createdAt: 'DESC' },
    });
    if (!payment) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'COMPLETED_PAYMENT_NOT_FOUND',
        'Không tìm thấy thanh toán hoàn tất của đơn',
      );
    }
    if (payment.providerPayload?.kind === 'complete' || payment.providerPayload?.kind === 'fee')
      throw new AppException(409, 'LEDGER_REFUND', 'Khoản này phải xử lý qua sổ quyết toán');
    const refundAmount = dto.amount ?? Number(payment.amount);
    if (refundAmount <= 0 || refundAmount > Number(payment.amount)) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_REFUND_AMOUNT',
        'Số tiền hoàn không hợp lệ',
      );
    }
    if (payment.provider === 'WALLET') {
      return this.walletService.refundForBooking(
        payment.customerId,
        dto.bookingId,
        refundAmount,
        dto.reason,
      );
    }
    payment.status = 'REFUND_PENDING';
    payment.providerPayload = {
      ...payment.providerPayload,
      refund: { refundId: `REF-${randomUUID()}`, amount: refundAmount, reason: dto.reason || null },
    };
    await this.paymentRepo.save(payment);
    payment.status = 'REFUNDED';
    await this.paymentRepo.save(payment);
    return {
      bookingId: dto.bookingId,
      amount: refundAmount,
      status: 'REFUNDED',
      refundTxnId: (payment.providerPayload?.refund as { refundId?: string })?.refundId,
    };
  }

  settleBooking(dto: BookingSettlementDto) {
    return this.walletService.settleBooking(dto);
  }
}
