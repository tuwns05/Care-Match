import { CollectionsService } from './collections.service';
import { OutcomesService } from './outcomes.service';
import { ChooseRefund, PayDebt, Reconcile } from './dto/collections.dto';
import { PayoutService, Complaint, Resolution } from './payout.service';
import { ParseUUIDPipe } from '@nestjs/common';
import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, PaginationQueryDto, Public, Roles } from '@app/common';
import { JwtUserPayload, Role } from '@app/contracts';
import { CreateDepositDto } from './dto/wallet-deposit.dto';
import {
  CreateWalletPaymentDto,
  CreateWithdrawalDto,
  ListWithdrawalsQueryDto,
  ProcessWithdrawalDto,
} from './dto/wallet.dto';
import { WalletService } from './wallet.service';

@ApiTags('Wallet')
@ApiBearerAuth('bearer')
@Controller('wallet')
export class WalletController {
  constructor(
    private readonly walletService: WalletService,
    private payouts: PayoutService,
    private collections: CollectionsService,
    private outcomes: OutcomesService,
  ) {}
  @Roles(Role.CUSTOMER)
  @Get('debts')
  debts(@CurrentUser('sub') customer: string) {
    return this.outcomes.debts(customer);
  }

  @Roles(Role.CUSTOMER)
  @Post('debts/:id')
  payDebt(
    @CurrentUser('sub') customer: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: PayDebt,
  ) {
    return this.collections.payDebt(customer, id, dto);
  }

  @Roles(Role.CUSTOMER, Role.ADMIN)
  @Get('refunds')
  refunds(@CurrentUser() user: JwtUserPayload) {
    return this.outcomes.refunds(user.role === Role.ADMIN ? undefined : user.sub);
  }

  @Roles(Role.CUSTOMER)
  @Post('refunds/:id/choose')
  choose(
    @CurrentUser('sub') customer: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ChooseRefund,
  ) {
    return this.outcomes.choose(customer, id, dto);
  }

  @Roles(Role.ADMIN)
  @Post('refunds/:id')
  reconcile(
    @CurrentUser('sub') admin: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: Reconcile,
  ) {
    return this.outcomes.reconcile(admin, id, dto.reference.trim());
  }

  @Roles(Role.CUSTOMER)
  @Get('claims')
  claims(@CurrentUser('sub') customer: string) {
    return this.payouts.list(customer);
  }
  @Roles(Role.ADMIN)
  @Get('claims/review/:id/photo')
  photo(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.payouts.photo(id);
  }
  @Roles(Role.ADMIN)
  @Get('claims/review')
  review() {
    return this.payouts.list();
  }
  @Roles(Role.CUSTOMER)
  @Post('claims/:id')
  complain(
    @CurrentUser('sub') customer: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: Complaint,
  ) {
    return this.payouts.complain(id, customer, dto);
  }
  @Roles(Role.ADMIN)
  @Post('claims/:id/resolve')
  resolve(
    @CurrentUser('sub') admin: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: Resolution,
  ) {
    return this.payouts.resolve(id, admin, dto);
  }

  @Roles(Role.CUSTOMER, Role.CAREGIVER)
  @Get('me')
  @ApiOperation({ summary: 'Số dư và lịch sử giao dịch ví của tài khoản' })
  getMyWallet(@CurrentUser('sub') userId: string, @Query() query: PaginationQueryDto) {
    return this.walletService.getMyWallet(userId, query);
  }

  @Roles(Role.ADMIN)
  @Get('admin')
  @ApiOperation({ summary: 'Số dư và lịch sử giao dịch ví quản trị hệ thống' })
  getAdminWallet(@Query() query: PaginationQueryDto) {
    return this.walletService.getAdminWallet(query);
  }

  @Roles(Role.CUSTOMER, Role.CAREGIVER)
  @Post('deposits')
  @ApiOperation({ summary: 'Tạo yêu cầu nạp tiền ví qua PayOS' })
  createDeposit(@CurrentUser('sub') userId: string, @Body() dto: CreateDepositDto) {
    return this.walletService.createDeposit(userId, dto);
  }

  @Roles(Role.CUSTOMER, Role.CAREGIVER)
  @Get('deposits/:orderCode')
  @ApiOperation({ summary: 'Kiểm tra trạng thái lần nạp tiền PayOS' })
  getDepositStatus(@CurrentUser('sub') userId: string, @Param('orderCode') orderCode: string) {
    return this.walletService.getDepositStatus(userId, orderCode);
  }

  @Roles(Role.CUSTOMER)
  @Post('payments')
  @ApiOperation({ summary: 'Thanh toán trực tiếp cho đơn bằng số dư ví' })
  payWithWallet(@CurrentUser('sub') userId: string, @Body() dto: CreateWalletPaymentDto) {
    return this.walletService.payForBooking(userId, dto.bookingId, dto.amount);
  }

  @Public()
  @Post('deposit/webhook/payos')
  @ApiOperation({ summary: 'Nhận webhook thanh toán PayOS để cộng tiền tự động vào ví' })
  async handlePayosWebhook(@Body() payload: Record<string, unknown>) {
    return (
      (await this.collections.webhook(payload)) ?? this.walletService.handlePayosWebhook(payload)
    );
  }

  @Roles(Role.CAREGIVER)
  @Post('withdrawals')
  @ApiOperation({ summary: 'Yêu cầu rút tiền từ ví thu nhập (CAREGIVER)' })
  requestWithdrawal(@CurrentUser('sub') userId: string, @Body() dto: CreateWithdrawalDto) {
    return this.walletService.requestWithdrawal(userId, dto);
  }

  @Roles(Role.CAREGIVER, Role.ADMIN)
  @Get('withdrawals')
  @ApiOperation({ summary: 'Danh sách yêu cầu rút tiền (CAREGIVER của mình, ADMIN tất cả)' })
  listWithdrawals(@CurrentUser() user: JwtUserPayload, @Query() query: ListWithdrawalsQueryDto) {
    return this.walletService.listWithdrawals(user.sub, user.role as 'CAREGIVER' | 'ADMIN', query);
  }

  @Roles(Role.ADMIN)
  @Patch('withdrawals/:id')
  @ApiOperation({ summary: 'Duyệt hoặc từ chối yêu cầu rút tiền (ADMIN)' })
  processWithdrawal(@Param('id') id: string, @Body() dto: ProcessWithdrawalDto) {
    return this.walletService.processWithdrawal(id, dto);
  }
}
