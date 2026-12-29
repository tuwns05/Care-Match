import { applyDebt, obligations, platformId } from './booking-ledger';
import { missing } from './ledger.policy';
import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { PaginationQueryDto } from '@app/common';
import { AppException, createPaginatedResult } from '@app/common';
import {
  CreateWithdrawalDto,
  ListWithdrawalsQueryDto,
  ProcessWithdrawalDto,
} from './dto/wallet.dto';
import { CreateDepositDto } from './dto/wallet-deposit.dto';
import { WalletEntity } from './entities/wallet.entity';
import { WalletTransactionEntity } from './entities/wallet-transaction.entity';
import { PayosProvider } from '../payments/providers/payos.provider';
import { PaymentEntity } from '../payments/entities/payment.entity';
import { BookingFundsDto } from '../payments/dto/payments.dto';
import { BookingSettlementDto } from './dto/booking-settlement.dto';

export const PLATFORM_ADMIN_WALLET_USER_ID = platformId;

@Injectable()
export class WalletService {
  constructor(
    @InjectRepository(WalletEntity)
    private readonly walletRepo: Repository<WalletEntity>,
    @InjectRepository(WalletTransactionEntity)
    private readonly transactionRepo: Repository<WalletTransactionEntity>,
    private readonly dataSource: DataSource,
    private readonly payosProvider: PayosProvider,
  ) {}

  async getMyWallet(userId: string, query: PaginationQueryDto) {
    return this.getWalletSummary(userId, query);
  }

  async getAdminWallet(query: PaginationQueryDto) {
    return this.getWalletSummary(PLATFORM_ADMIN_WALLET_USER_ID, query);
  }

  private async getWalletSummary(userId: string, query: PaginationQueryDto) {
    const wallet = await this.ensureWallet(userId);
    const skip = (query.page - 1) * query.limit;
    const [items, total] = await this.transactionRepo.findAndCount({
      where: { userId },
      order: { createdAt: 'DESC' },
      skip,
      take: query.limit,
    });
    const held = await this.transactionRepo
      .createQueryBuilder('tx')
      .select('SUM(tx.amount)', 'amount')
      .where({ userId, type: 'PAYMENT', provider: 'WALLET', status: 'PENDING' })
      .getRawOne<{ amount: string | null }>();
    return {
      wallet: {
        ...this.sanitizeWallet(wallet),
        ...(await obligations(this.dataSource.manager, userId)),
        debt: Number(wallet.debt),
        heldBalance: Number(held?.amount ?? 0),
      },
      transactions: createPaginatedResult(
        items.map((item) => this.sanitizeTransaction(item)),
        total,
        query.page,
        query.limit,
      ),
    };
  }

  async settleBooking(dto: BookingSettlementDto) {
    if (
      !Number.isSafeInteger(dto.amount) ||
      dto.amount <= 0 ||
      dto.caregiverId === PLATFORM_ADMIN_WALLET_USER_ID
    ) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_BOOKING_SETTLEMENT',
        'Thông tin chia doanh thu không hợp lệ',
      );
    }

    const { caregiverAmount, platformAmount } = calculateBookingShares(dto.amount);
    if (caregiverAmount < 1 || platformAmount < 1) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'BOOKING_SETTLEMENT_AMOUNT_TOO_SMALL',
        'Số tiền lịch khám quá nhỏ để chia doanh thu',
      );
    }
    const payoutReference = `BOOKING-PAYOUT-${dto.bookingId}`;
    const platformReference = `PLATFORM-FEE-${dto.bookingId}`;
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      const paymentRepo = queryRunner.manager.getRepository(PaymentEntity);
      const payment = await paymentRepo
        .createQueryBuilder('payment')
        .setLock('pessimistic_write')
        .where('payment.bookingId = :bookingId', { bookingId: dto.bookingId })
        .andWhere('payment.status = :status', { status: 'COMPLETED' })
        .orderBy('payment.createdAt', 'DESC')
        .getOne();
      if (!payment) {
        throw new AppException(
          HttpStatus.NOT_FOUND,
          'COMPLETED_PAYMENT_NOT_FOUND',
          'Không tìm thấy thanh toán hoàn tất của lịch khám',
        );
      }
      if (payment.providerPayload?.kind === 'complete' || payment.providerPayload?.kind === 'fee')
        throw new AppException(409, 'LEDGER_SETTLED', 'Ca đã quyết toán theo sổ thu nhập');
      if (Number(payment.amount) !== dto.amount) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'BOOKING_SETTLEMENT_AMOUNT_MISMATCH',
          'Số tiền chia doanh thu không khớp với thanh toán',
        );
      }

      const transactionRepo = queryRunner.manager.getRepository(WalletTransactionEntity);
      const existingPayout = await transactionRepo.findOne({
        where: { reference: payoutReference },
      });
      const existingPlatformFee = await transactionRepo.findOne({
        where: { reference: platformReference },
      });
      if (existingPayout || existingPlatformFee) {
        if (
          !existingPayout ||
          !existingPlatformFee ||
          existingPayout.status !== 'COMPLETED' ||
          existingPlatformFee.status !== 'COMPLETED' ||
          existingPayout.userId !== dto.caregiverId ||
          Number(existingPayout.amount) !== caregiverAmount ||
          existingPlatformFee.userId !== PLATFORM_ADMIN_WALLET_USER_ID ||
          Number(existingPlatformFee.amount) !== platformAmount
        ) {
          throw new AppException(
            HttpStatus.CONFLICT,
            'BOOKING_SETTLEMENT_INCONSISTENT',
            'Giao dịch chia doanh thu hiện có không nhất quán',
          );
        }
        await queryRunner.commitTransaction();
        return {
          bookingId: dto.bookingId,
          amount: dto.amount,
          caregiverAmount,
          platformAmount,
          status: 'COMPLETED',
          alreadyProcessed: true,
        };
      }

      const walletRepo = queryRunner.manager.getRepository(WalletEntity);
      const walletUserIds = [dto.caregiverId, PLATFORM_ADMIN_WALLET_USER_ID].sort();
      await walletRepo
        .createQueryBuilder()
        .insert()
        .values(
          walletUserIds.map((userId) => ({
            userId,
            balance: '0',
            currency: 'VND',
          })),
        )
        .orIgnore()
        .execute();
      const wallets = await walletRepo
        .createQueryBuilder('wallet')
        .setLock('pessimistic_write')
        .where('wallet.userId IN (:...userIds)', { userIds: walletUserIds })
        .orderBy('wallet.userId', 'ASC')
        .getMany();
      const caregiverWallet = wallets.find((wallet) => wallet.userId === dto.caregiverId);
      const platformWallet = wallets.find(
        (wallet) => wallet.userId === PLATFORM_ADMIN_WALLET_USER_ID,
      );
      if (!caregiverWallet || !platformWallet) {
        throw new AppException(
          HttpStatus.INTERNAL_SERVER_ERROR,
          'SETTLEMENT_WALLETS_UNAVAILABLE',
          'Không thể khởi tạo ví nhận doanh thu',
        );
      }

      const caregiverBalanceBefore = Number(caregiverWallet.balance);
      const platformBalanceBefore = Number(platformWallet.balance);
      caregiverWallet.balance = String(caregiverBalanceBefore + caregiverAmount);
      platformWallet.balance = String(platformBalanceBefore + platformAmount);
      await walletRepo.save([caregiverWallet, platformWallet]);

      const metadata = {
        bookingId: dto.bookingId,
        totalAmount: dto.amount,
        caregiverAmount,
        platformAmount,
        caregiverSharePercent: 85,
        platformSharePercent: 15,
      };
      await transactionRepo.save([
        transactionRepo.create({
          userId: dto.caregiverId,
          type: 'BOOKING_PAYOUT',
          status: 'COMPLETED',
          amount: String(caregiverAmount),
          balanceBefore: String(caregiverBalanceBefore),
          balanceAfter: caregiverWallet.balance,
          reference: payoutReference,
          provider: 'INTERNAL',
          description: `Thu nhập từ lịch khám ${dto.bookingId}`,
          metadata,
        }),
        transactionRepo.create({
          userId: PLATFORM_ADMIN_WALLET_USER_ID,
          type: 'PLATFORM_FEE',
          status: 'COMPLETED',
          amount: String(platformAmount),
          balanceBefore: String(platformBalanceBefore),
          balanceAfter: platformWallet.balance,
          reference: platformReference,
          provider: 'INTERNAL',
          description: `Phí nền tảng 15% từ lịch khám ${dto.bookingId}`,
          metadata,
        }),
      ]);

      await queryRunner.commitTransaction();
      return {
        bookingId: dto.bookingId,
        amount: dto.amount,
        caregiverAmount,
        platformAmount,
        status: 'COMPLETED',
        alreadyProcessed: false,
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  async createDeposit(userId: string, dto: CreateDepositDto) {
    await this.ensureWallet(userId);
    const orderCode = Number(`${Date.now()}${Math.floor(Math.random() * 100)}`);
    const reference = `TOPUP-${orderCode}`;
    const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
    const returnUrl = `${frontendUrl}/wallet?topup=success&orderCode=${orderCode}`;

    const transaction = this.transactionRepo.create({
      userId,
      type: 'TOP_UP',
      status: 'PENDING',
      amount: String(dto.amount),
      balanceBefore: null,
      balanceAfter: null,
      reference,
      provider: 'PAYOS',
      description: 'Nạp tiền vào ví',
      metadata: { orderCode, checkoutUrl: null },
    });
    await this.transactionRepo.save(transaction);

    try {
      const payment = await this.payosProvider.createDeposit({
        orderCode,
        amount: dto.amount,
        description: 'Nap tien vi Care Match',
        returnUrl,
        cancelUrl: `${frontendUrl}/wallet?topup=cancelled&orderCode=${orderCode}`,
      });
      transaction.metadata = {
        orderCode,
        paymentLinkId: payment.paymentLinkId,
        checkoutUrl: payment.checkoutUrl,
        qrCode: payment.qrCode,
        qrCodeDataUrl: payment.qrCodeDataUrl,
      };
      await this.transactionRepo.save(transaction);
      return {
        orderCode,
        amount: dto.amount,
        status: 'PENDING',
        checkoutUrl: payment.checkoutUrl,
        qrCode: payment.qrCode,
        qrCodeDataUrl: payment.qrCodeDataUrl,
        paymentLinkId: payment.paymentLinkId,
      };
    } catch (error) {
      transaction.status = 'CANCELLED';
      await this.transactionRepo.save(transaction);
      throw new AppException(
        HttpStatus.BAD_GATEWAY,
        'PAYOS_CREATE_PAYMENT_FAILED',
        error instanceof Error ? error.message : 'Không thể tạo yêu cầu thanh toán PayOS',
      );
    }
  }

  async getDepositStatus(userId: string, orderCode: string) {
    const reference = `TOPUP-${orderCode}`;
    const transaction = await this.transactionRepo.findOne({
      where: { userId, reference, type: 'TOP_UP' },
    });
    if (!transaction) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'TOP_UP_NOT_FOUND',
        'Không tìm thấy lần nạp tiền',
      );
    }
    if (transaction.status === 'PENDING') {
      try {
        const status = await this.payosProvider.getDepositStatus(Number(orderCode));
        if (status.status === 'PAID' && status.amount !== undefined) {
          await this.completeTopUp(reference, status.amount, {
            reconciled: true,
            payosStatus: status.status,
          });
          const updated = await this.transactionRepo.findOne({
            where: { userId, reference, type: 'TOP_UP' },
          });
          if (updated) return this.sanitizeTransaction(updated);
        }
        if (status.status === 'CANCELLED' || status.status === 'EXPIRED') {
          transaction.status = 'CANCELLED';
          await this.transactionRepo.save(transaction);
        }
      } catch {
        // Keep the pending transaction and let the next poll retry reconciliation.
      }
    }
    return this.sanitizeTransaction(transaction);
  }

  private async completeTopUp(
    reference: string,
    paidAmount: number,
    reconciliation: Record<string, unknown>,
  ): Promise<boolean> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      const txRepo = queryRunner.manager.getRepository(WalletTransactionEntity);
      const transaction = await txRepo
        .createQueryBuilder('tx')
        .setLock('pessimistic_write')
        .where('tx.reference = :reference', { reference })
        .getOne();
      if (!transaction || transaction.status === 'COMPLETED') {
        await queryRunner.commitTransaction();
        return false;
      }
      if (transaction.status !== 'PENDING') {
        await queryRunner.commitTransaction();
        return false;
      }
      if (Number(transaction.amount) !== paidAmount) {
        transaction.status = 'FAILED';
        transaction.metadata = { ...transaction.metadata, ...reconciliation, amountMismatch: true };
        await txRepo.save(transaction);
        await queryRunner.commitTransaction();
        return false;
      }

      const walletRepo = queryRunner.manager.getRepository(WalletEntity);
      let wallet = await walletRepo
        .createQueryBuilder('wallet')
        .setLock('pessimistic_write')
        .where('wallet.userId = :userId', { userId: transaction.userId })
        .getOne();
      if (!wallet) {
        wallet = walletRepo.create({ userId: transaction.userId, balance: '0', currency: 'VND' });
      }
      const balanceBefore = Number(wallet.balance);
      const balanceAfter = balanceBefore + paidAmount;
      wallet.balance = String(balanceAfter);
      await walletRepo.save(wallet);
      await applyDebt(queryRunner.manager, wallet);

      transaction.status = 'COMPLETED';
      transaction.balanceBefore = String(balanceBefore);
      transaction.balanceAfter = wallet.balance;
      transaction.metadata = { ...transaction.metadata, ...reconciliation };
      await txRepo.save(transaction);
      await queryRunner.commitTransaction();
      return true;
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  async handlePayosWebhook(payload: Record<string, unknown>) {
    const result = this.payosProvider.verifyWebhook(payload);
    if (!result.isValid || !result.orderCode || !result.amount) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_PAYOS_SIGNATURE',
        'Webhook PayOS không hợp lệ',
      );
    }
    if (!result.isSuccess) {
      return { received: true, processed: false };
    }

    const reference = `TOPUP-${result.orderCode}`;
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      const transaction = await queryRunner.manager
        .getRepository(WalletTransactionEntity)
        .createQueryBuilder('tx')
        .setLock('pessimistic_write')
        .where('tx.reference = :reference', { reference })
        .getOne();
      if (!transaction) {
        await queryRunner.commitTransaction();
        return { received: true, processed: false };
      }
      if (transaction.status === 'COMPLETED') {
        await queryRunner.commitTransaction();
        return { received: true, processed: false, reason: 'ALREADY_PROCESSED' };
      }
      if (transaction.status !== 'PENDING') {
        await queryRunner.commitTransaction();
        return { received: true, processed: false };
      }
      if (Number(transaction.amount) !== result.amount) {
        transaction.status = 'FAILED';
        transaction.metadata = { ...transaction.metadata, webhook: payload };
        await queryRunner.manager.getRepository(WalletTransactionEntity).save(transaction);
        await queryRunner.commitTransaction();
        return { received: true, processed: false, reason: 'AMOUNT_MISMATCH' };
      }

      const walletRepo = queryRunner.manager.getRepository(WalletEntity);
      let wallet = await walletRepo
        .createQueryBuilder('wallet')
        .setLock('pessimistic_write')
        .where('wallet.userId = :userId', { userId: transaction.userId })
        .getOne();
      if (!wallet) {
        wallet = walletRepo.create({ userId: transaction.userId, balance: '0', currency: 'VND' });
      }
      const balanceBefore = Number(wallet.balance);
      const balanceAfter = balanceBefore + result.amount;
      wallet.balance = String(balanceAfter);
      await walletRepo.save(wallet);
      await applyDebt(queryRunner.manager, wallet);

      transaction.status = 'COMPLETED';
      transaction.balanceBefore = String(balanceBefore);
      transaction.balanceAfter = wallet.balance;
      transaction.metadata = { ...transaction.metadata, webhook: payload };
      await queryRunner.manager.getRepository(WalletTransactionEntity).save(transaction);
      await queryRunner.commitTransaction();
      return { received: true, processed: true };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  // balance is spendable. A pending PAYMENT reserves funds without recording a completed payment.
  async bookingFunds({ customerId, bookingId, amount, action }: BookingFundsDto) {
    if (!Number.isSafeInteger(amount) || amount < 1) {
      throw new AppException(400, 'INVALID_HOLD_AMOUNT', 'Số tiền tạm giữ không hợp lệ');
    }
    const reference = `WALLET-PAY-${bookingId}`;
    return this.dataSource.transaction(async (manager) => {
      const wallets = manager.getRepository(WalletEntity);
      const transactions = manager.getRepository(WalletTransactionEntity);
      const wallet = await wallets.findOne({
        where: { userId: customerId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!wallet) {
        if (action === 'release') return { status: 'RELEASED' };
        throw new AppException(400, 'INSUFFICIENT_BALANCE', 'Số dư ví không đủ');
      }
      const tx = await transactions.findOne({ where: { reference } });
      if (
        tx &&
        (tx.userId !== customerId ||
          Number(tx.amount) !== amount ||
          tx.type !== 'PAYMENT' ||
          tx.metadata?.reserved !== true)
      ) {
        throw new AppException(409, 'HOLD_MISMATCH', 'Thông tin tạm giữ không khớp');
      }
      const target = { hold: 'PENDING', capture: 'COMPLETED', release: 'CANCELLED' } as const;
      if (tx?.status === target[action]) return { status: tx.status };
      if (tx && tx.status !== 'PENDING') {
        throw new AppException(409, 'HOLD_CLOSED', 'Khoản tạm giữ đã được xử lý');
      }
      const balance = Number(wallet.balance);
      if (action === 'hold') {
        if (balance < amount) {
          throw new AppException(400, 'INSUFFICIENT_BALANCE', 'Số dư ví không đủ');
        }
        wallet.balance = String(balance - amount);
        await wallets.save(wallet);
        await transactions.insert({
          userId: customerId,
          reference,
          amount: String(amount),
          type: 'PAYMENT',
          status: 'PENDING',
          provider: 'WALLET',
          balanceBefore: String(balance),
          balanceAfter: wallet.balance,
          metadata: { bookingId, reserved: true },
          description: `Tạm giữ cho đơn ${bookingId}`,
        });
        return { status: 'PENDING' };
      }
      if (action === 'release') {
        if (tx) {
          wallet.balance = String(balance + amount);
          await wallets.save(wallet);
          tx.status = 'CANCELLED';
          tx.description = `Đã giải phóng tiền tạm giữ cho đơn ${bookingId}`;
          tx.metadata = {
            ...tx.metadata,
            releasedAt: new Date().toISOString(),
            releasedBalance: wallet.balance,
          };
          await transactions.save(tx);
        } else {
          // A release can arrive before the original hold after an HTTP timeout.
          await transactions.insert({
            userId: customerId,
            reference,
            amount: String(amount),
            type: 'PAYMENT',
            status: 'CANCELLED',
            provider: 'WALLET',
            balanceBefore: wallet.balance,
            balanceAfter: wallet.balance,
            metadata: { bookingId, reserved: true },
            description: `Đã hủy yêu cầu tạm giữ cho đơn ${bookingId}`,
          });
        }
        return { status: 'CANCELLED' };
      }
      if (!tx || action !== 'capture') {
        throw new AppException(409, 'HOLD_REQUIRED', 'Không có khoản tạm giữ hợp lệ');
      }
      await manager.getRepository(PaymentEntity).insert({
        bookingId,
        customerId,
        amount: tx.amount,
        provider: 'WALLET',
        transactionRef: reference,
        status: 'COMPLETED',
      });
      tx.status = 'COMPLETED';
      tx.description = `Thanh toán đơn đặt lịch ${bookingId}`;
      await transactions.save(tx);
      return { status: 'COMPLETED' };
    });
  }

  async payForBooking(userId: string, bookingId: string, amount: number) {
    if (!bookingId || amount <= 0) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_WALLET_PAYMENT',
        'Thông tin thanh toán ví không hợp lệ',
      );
    }
    const reference = `WALLET-PAY-${bookingId}`;
    const transactionRef = `WALLET-PAY-${bookingId}`;

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      const walletRepo = queryRunner.manager.getRepository(WalletEntity);
      const wallet = await walletRepo
        .createQueryBuilder('wallet')
        .setLock('pessimistic_write')
        .where('wallet.userId = :userId', { userId })
        .getOne();

      const txRepo = queryRunner.manager.getRepository(WalletTransactionEntity);
      const existingTransaction = await txRepo.findOne({ where: { reference } });
      if (
        existingTransaction &&
        (existingTransaction.userId !== userId || existingTransaction.status !== 'COMPLETED')
      ) {
        throw new AppException(409, 'WALLET_PAYMENT_CONFLICT', 'Đơn đã có giao dịch ví');
      }
      if (existingTransaction?.status === 'COMPLETED') {
        if (Number(existingTransaction.amount) !== amount) {
          throw new AppException(
            HttpStatus.CONFLICT,
            'WALLET_PAYMENT_AMOUNT_MISMATCH',
            'Số tiền thanh toán không khớp giao dịch đã xử lý',
          );
        }
        await queryRunner.commitTransaction();
        return {
          bookingId,
          amount: Number(existingTransaction.amount),
          status: 'COMPLETED',
          provider: 'WALLET',
          transactionRef,
          alreadyProcessed: true,
        };
      }

      if (!wallet) {
        throw new AppException(HttpStatus.BAD_REQUEST, 'INSUFFICIENT_BALANCE', 'Số dư ví không đủ');
      }
      const balanceBefore = Number(wallet.balance);
      if (balanceBefore < amount) {
        throw new AppException(HttpStatus.BAD_REQUEST, 'INSUFFICIENT_BALANCE', 'Số dư ví không đủ');
      }
      const balanceAfter = balanceBefore - amount;
      wallet.balance = String(balanceAfter);
      await walletRepo.save(wallet);

      const transaction = txRepo.create({
        userId,
        type: 'PAYMENT',
        status: 'COMPLETED',
        amount: String(amount),
        balanceBefore: String(balanceBefore),
        balanceAfter: String(balanceAfter),
        reference,
        provider: 'WALLET',
        description: `Thanh toán đơn đặt lịch ${bookingId}`,
        metadata: { bookingId },
      });
      await txRepo.save(transaction);

      const paymentRepo = queryRunner.manager.getRepository(PaymentEntity);
      let payment = await paymentRepo.findOne({ where: { transactionRef } });
      if (!payment) {
        payment = paymentRepo.create({
          bookingId,
          customerId: userId,
          amount: String(amount),
          provider: 'WALLET',
          transactionRef,
          paymentUrl: null,
          status: 'COMPLETED',
        });
      } else {
        payment.status = 'COMPLETED';
        payment.amount = String(amount);
      }
      await paymentRepo.save(payment);

      await queryRunner.commitTransaction();
      return {
        bookingId,
        amount,
        status: 'COMPLETED',
        provider: 'WALLET',
        transactionRef,
        walletTransactionId: transaction.id,
        alreadyProcessed: false,
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  async refundForBooking(userId: string, bookingId: string, amount: number, reason?: string) {
    const paymentRef = `WALLET-PAY-${bookingId}`;
    const refundRef = `WALLET-REFUND-${randomUUID()}`;
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      const paymentRepo = queryRunner.manager.getRepository(PaymentEntity);
      const payment = await paymentRepo.findOne({
        where: { bookingId, transactionRef: paymentRef, status: 'COMPLETED' },
      });
      if (!payment) {
        throw new AppException(
          HttpStatus.NOT_FOUND,
          'COMPLETED_PAYMENT_NOT_FOUND',
          'Không tìm thấy thanh toán ví đã hoàn tất',
        );
      }

      const walletRepo = queryRunner.manager.getRepository(WalletEntity);
      const wallet = await walletRepo
        .createQueryBuilder('wallet')
        .setLock('pessimistic_write')
        .where('wallet.userId = :userId', { userId })
        .getOne();
      if (!wallet) {
        throw new AppException(HttpStatus.NOT_FOUND, 'WALLET_NOT_FOUND', 'Không tìm thấy ví');
      }

      const balanceBefore = Number(wallet.balance);
      const balanceAfter = balanceBefore + amount;
      wallet.balance = String(balanceAfter);
      await walletRepo.save(wallet);

      const transaction = queryRunner.manager.getRepository(WalletTransactionEntity).create({
        userId,
        type: 'REFUND',
        status: 'COMPLETED',
        amount: String(amount),
        balanceBefore: String(balanceBefore),
        balanceAfter: String(balanceAfter),
        reference: refundRef,
        provider: 'WALLET',
        description: reason
          ? `Hoàn tiền đơn ${bookingId} - ${reason}`
          : `Hoàn tiền đơn ${bookingId}`,
        metadata: { bookingId, paymentRef, reason: reason || null },
      });
      await queryRunner.manager.getRepository(WalletTransactionEntity).save(transaction);

      payment.status = 'REFUNDED';
      payment.providerPayload = {
        ...(payment.providerPayload || {}),
        refund: { refundId: refundRef, amount, reason: reason || null },
      };
      await paymentRepo.save(payment);
      await queryRunner.commitTransaction();
      return {
        bookingId,
        amount,
        status: 'REFUNDED',
        refundTxnId: refundRef,
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  async requestWithdrawal(userId: string, dto: CreateWithdrawalDto) {
    if (!dto.bankInfo?.accountNumber || !dto.bankInfo?.bankName || !dto.bankInfo?.accountHolder) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_BANK_INFO',
        'Thiếu thông tin tài khoản ngân hàng',
      );
    }
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      const walletRepo = queryRunner.manager.getRepository(WalletEntity);
      let wallet = await walletRepo
        .createQueryBuilder('wallet')
        .setLock('pessimistic_write')
        .where('wallet.userId = :userId', { userId })
        .getOne();
      if (!wallet) wallet = walletRepo.create({ userId, balance: '0', currency: 'VND' });
      const liability = await obligations(queryRunner.manager, userId);
      if (
        Number(wallet.debt) > 0 ||
        liability.customerDue > 0 ||
        missing(Number(wallet.balance), 0, liability.committedFees, dto.amount) > 0
      )
        throw new AppException(
          409,
          'DEBT_OR_COMMITMENTS',
          'Cần thanh toán nợ hoặc giữ đủ hạn mức cho các ca tiền mặt đã nhận',
        );
      if (Number(wallet.balance) < dto.amount) {
        throw new AppException(HttpStatus.BAD_REQUEST, 'INSUFFICIENT_BALANCE', 'Số dư ví không đủ');
      }
      const balanceBefore = Number(wallet.balance);
      const balanceAfter = balanceBefore - dto.amount;
      wallet.balance = String(balanceAfter);
      await walletRepo.save(wallet);

      const transaction = queryRunner.manager.getRepository(WalletTransactionEntity).create({
        userId,
        type: 'WITHDRAWAL',
        status: 'PENDING',
        amount: String(dto.amount),
        balanceBefore: String(balanceBefore),
        balanceAfter: String(balanceAfter),
        reference: `WITHDRAW-${randomUUID()}`,
        provider: 'BANK_TRANSFER',
        description: 'Yêu cầu rút tiền',
        bankInfo: dto.bankInfo,
      });
      await queryRunner.manager.getRepository(WalletTransactionEntity).save(transaction);
      await queryRunner.commitTransaction();
      return this.sanitizeTransaction(transaction);
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  async listWithdrawals(
    userId: string,
    role: 'CAREGIVER' | 'ADMIN',
    query: ListWithdrawalsQueryDto,
  ) {
    const skip = (query.page - 1) * query.limit;
    const qb = this.transactionRepo
      .createQueryBuilder('tx')
      .where('tx.type = :type', { type: 'WITHDRAWAL' })
      .orderBy('tx.createdAt', 'DESC')
      .skip(skip)
      .take(query.limit);
    if (role === 'CAREGIVER') qb.andWhere('tx.userId = :userId', { userId });
    if (query.status) qb.andWhere('tx.status = :status', { status: query.status });
    const [items, total] = await qb.getManyAndCount();
    return createPaginatedResult(
      items.map((item) => this.sanitizeTransaction(item)),
      total,
      query.page,
      query.limit,
    );
  }

  async processWithdrawal(id: string, dto: ProcessWithdrawalDto) {
    if (!['COMPLETED', 'REJECTED'].includes(dto.status)) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_WITHDRAWAL_STATUS',
        'Trạng thái không hợp lệ',
      );
    }
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      const txRepo = queryRunner.manager.getRepository(WalletTransactionEntity);
      const transaction = await txRepo
        .createQueryBuilder('tx')
        .setLock('pessimistic_write')
        .where('tx.id = :id', { id })
        .getOne();
      if (!transaction || transaction.type !== 'WITHDRAWAL') {
        throw new AppException(
          HttpStatus.NOT_FOUND,
          'WITHDRAWAL_NOT_FOUND',
          'Không tìm thấy yêu cầu rút tiền',
        );
      }
      if (transaction.status !== 'PENDING') {
        throw new AppException(
          HttpStatus.CONFLICT,
          'WITHDRAWAL_ALREADY_PROCESSED',
          'Yêu cầu đã được xử lý',
        );
      }
      if (dto.status === 'REJECTED') {
        const walletRepo = queryRunner.manager.getRepository(WalletEntity);
        const wallet = await walletRepo
          .createQueryBuilder('wallet')
          .setLock('pessimistic_write')
          .where('wallet.userId = :userId', { userId: transaction.userId })
          .getOne();
        if (wallet) {
          const refunded = Number(wallet.balance) + Number(transaction.amount);
          wallet.balance = String(refunded);
          await walletRepo.save(wallet);
          transaction.balanceAfter = String(refunded);
        }
        transaction.status = 'REJECTED';
      } else {
        transaction.status = 'COMPLETED';
      }
      transaction.description = dto.note
        ? `${transaction.description || 'Yêu cầu rút tiền'} - ${dto.note}`
        : transaction.description;
      await txRepo.save(transaction);
      await queryRunner.commitTransaction();
      return this.sanitizeTransaction(transaction);
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  private async ensureWallet(userId: string): Promise<WalletEntity> {
    await this.walletRepo
      .createQueryBuilder()
      .insert()
      .values({ userId, balance: '0', currency: 'VND' })
      .orIgnore()
      .execute();
    const wallet = await this.walletRepo.findOne({ where: { userId } });
    if (!wallet) {
      throw new AppException(
        HttpStatus.INTERNAL_SERVER_ERROR,
        'WALLET_UNAVAILABLE',
        'Không thể khởi tạo ví',
      );
    }
    return wallet;
  }

  private sanitizeWallet(wallet: WalletEntity) {
    return {
      id: wallet.id,
      userId: wallet.userId,
      balance: Number(wallet.balance),
      currency: wallet.currency,
      createdAt: wallet.createdAt,
      updatedAt: wallet.updatedAt,
    };
  }

  private sanitizeTransaction(transaction: WalletTransactionEntity) {
    return {
      id: transaction.id,
      userId: transaction.userId,
      type: transaction.type,
      status: transaction.status,
      amount: Number(transaction.amount),
      balanceBefore: transaction.balanceBefore === null ? null : Number(transaction.balanceBefore),
      balanceAfter: transaction.balanceAfter === null ? null : Number(transaction.balanceAfter),
      reference: transaction.reference,
      provider: transaction.provider,
      description: transaction.description,
      bankInfo: transaction.bankInfo,
      metadata: transaction.metadata,
      createdAt: transaction.createdAt,
      updatedAt: transaction.updatedAt,
    };
  }
}

export function calculateBookingShares(amount: number) {
  const caregiverAmount = Math.floor(amount / 100) * 85 + Math.floor(((amount % 100) * 85) / 100);
  return {
    caregiverAmount,
    platformAmount: amount - caregiverAmount,
  };
}
