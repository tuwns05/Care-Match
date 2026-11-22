import { Injectable, NotImplementedException } from '@nestjs/common';
import { PaginationQueryDto } from '@app/common';
import {
  CreateWithdrawalDto,
  ListWithdrawalsQueryDto,
  ProcessWithdrawalDto,
} from './dto/wallet.dto';

@Injectable()
export class WalletService {
  async getMyWallet(_query: PaginationQueryDto) {
    throw new NotImplementedException();
  }

  async requestWithdrawal(_dto: CreateWithdrawalDto) {
    throw new NotImplementedException();
  }

  async listWithdrawals(_query: ListWithdrawalsQueryDto) {
    throw new NotImplementedException();
  }

  async processWithdrawal(_id: string, _dto: ProcessWithdrawalDto) {
    throw new NotImplementedException();
  }
}
