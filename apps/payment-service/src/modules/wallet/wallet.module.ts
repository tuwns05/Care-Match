import { PayoutService } from './payout.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WalletTransactionEntity } from './entities/wallet-transaction.entity';
import { WalletEntity } from './entities/wallet.entity';
import { PayosProvider } from '../payments/providers/payos.provider';
import { WalletController } from './wallet.controller';
import { WalletService } from './wallet.service';
@Module({
  imports: [TypeOrmModule.forFeature([WalletEntity, WalletTransactionEntity])],
  controllers: [WalletController],
  providers: [PayoutService, WalletService, PayosProvider],
  exports: [WalletService],
})
export class WalletModule {}
