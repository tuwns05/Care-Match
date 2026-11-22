export interface PaymentProviderPort {
  createPaymentUrl(params: {
    bookingId: string;
    amount: number;
    returnUrl?: string;
  }): Promise<{ paymentUrl: string; transactionRef: string }>;

  verifyWebhook(payload: Record<string, unknown>): Promise<{
    isValid: boolean;
    transactionRef?: string;
    isSuccess?: boolean;
  }>;

  refund(params: {
    transactionRef: string;
    amount: number;
    reason?: string;
  }): Promise<{ refundTxnId: string }>;
}
