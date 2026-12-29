import type { PaginatedResult } from '../types';
import { apiRequest } from './client';

export interface WalletInfo {
  id: string;
  userId: string;
  balance: number;
  heldBalance?: number;
  waitingIncome?: number;
  disputedIncome?: number;
  debt?: number;
  customerDue?: number;
  pendingFees?: number;
  committedFees?: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
}

export interface WalletTransaction {
  id: string;
  userId: string;
  type: 'TOP_UP' | 'WITHDRAWAL' | 'PAYMENT' | 'REFUND' | 'BOOKING_PAYOUT' | 'PLATFORM_FEE';
  status: 'PENDING' | 'COMPLETED' | 'FAILED' | 'REJECTED' | 'CANCELLED';
  amount: number;
  balanceBefore: number | null;
  balanceAfter: number | null;
  reference: string;
  provider: string | null;
  description: string | null;
  bankInfo: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
}

export interface MyWalletResponse {
  wallet: WalletInfo;
  transactions: PaginatedResult<WalletTransaction>;
}

export interface DepositResponse {
  orderCode: number;
  amount: number;
  status: 'PENDING';
  checkoutUrl: string;
  qrCode: string;
  qrCodeDataUrl: string;
  paymentLinkId: string;
}

export interface WalletPaymentResponse {
  bookingId: string;
  amount: number;
  status: 'COMPLETED';
  provider: 'WALLET';
  transactionRef: string;
  walletTransactionId?: string;
  alreadyProcessed: boolean;
}

export const walletApi = {
  getMe: (params?: { page?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<MyWalletResponse>(`/wallet/me${suffix}`);
  },
  getAdmin: (params?: { page?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<MyWalletResponse>(`/wallet/admin${suffix}`);
  },
  createDeposit: (amount: number) =>
    apiRequest<DepositResponse>('/wallet/deposits', {
      method: 'POST',
      body: { amount },
    }),
  getDepositStatus: (orderCode: number) =>
    apiRequest<WalletTransaction>(`/wallet/deposits/${orderCode}`),
  payForBooking: (bookingId: string, amount: number) =>
    apiRequest<WalletPaymentResponse>('/wallet/payments', {
      method: 'POST',
      body: { bookingId, amount },
    }),
  requestWithdrawal: (
    amount: number,
    bankInfo: {
      bankName: string;
      accountNumber: string;
      accountHolder: string;
    },
  ) =>
    apiRequest<WalletTransaction>('/wallet/withdrawals', {
      method: 'POST',
      body: { amount, bankInfo },
    }),
};
