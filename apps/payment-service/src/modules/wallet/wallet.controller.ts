import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PaginationQueryDto, Roles } from '@app/common';
import { Role } from '@app/contracts';
import {
  CreateWithdrawalDto,
  ListWithdrawalsQueryDto,
  ProcessWithdrawalDto,
} from './dto/wallet.dto';
import { WalletService } from './wallet.service';

@ApiTags('Wallet')
@ApiBearerAuth('bearer')
@Controller('wallet')
export class WalletController {
  constructor(private readonly walletService: WalletService) {}

  @Roles(Role.CAREGIVER)
  @Get('me')
  @ApiOperation({ summary: 'Số dư và lịch sử giao dịch ví của nhân viên (CAREGIVER)' })
  getMyWallet(@Query() query: PaginationQueryDto) {
    return this.walletService.getMyWallet(query);
  }

  @Roles(Role.CAREGIVER)
  @Post('withdrawals')
  @ApiOperation({ summary: 'Yêu cầu rút tiền từ ví thu nhập (CAREGIVER)' })
  requestWithdrawal(@Body() dto: CreateWithdrawalDto) {
    return this.walletService.requestWithdrawal(dto);
  }

  @Roles(Role.CAREGIVER, Role.ADMIN)
  @Get('withdrawals')
  @ApiOperation({ summary: 'Danh sách yêu cầu rút tiền (CAREGIVER của mình, ADMIN tất cả)' })
  listWithdrawals(@Query() query: ListWithdrawalsQueryDto) {
    return this.walletService.listWithdrawals(query);
  }

  @Roles(Role.ADMIN)
  @Patch('withdrawals/:id')
  @ApiOperation({ summary: 'Duyệt hoặc từ chối yêu cầu rút tiền (ADMIN)' })
  processWithdrawal(@Param('id') id: string, @Body() dto: ProcessWithdrawalDto) {
    return this.walletService.processWithdrawal(id, dto);
  }
}
