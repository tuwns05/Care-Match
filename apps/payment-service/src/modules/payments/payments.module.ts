import { BookingLedger } from '../wallet/booking-ledger';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PaymentEntity } from './entities/payment.entity';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { MockProvider } from './providers/mock.provider';
import { VnpayProvider } from './providers/vnpay.provider';
import { PayosProvider } from './providers/payos.provider';
import { WalletModule } from '../wallet/wallet.module';

@Module({
  imports: [TypeOrmModule.forFeature([PaymentEntity]), WalletModule],
  controllers: [PaymentsController],
  providers: [BookingLedger, PaymentsService, MockProvider, VnpayProvider, PayosProvider],
})
export class PaymentsModule {}
