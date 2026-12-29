import { CollectionsService } from '../wallet/collections.service';
import { OutcomesService } from '../wallet/outcomes.service';
import { Cancel, Funds, NoShow, Reverse } from '../wallet/dto/collections.dto';
import { IsArray, ArrayMinSize, ArrayMaxSize, IsUUID } from 'class-validator';
import { BookingLedger, CloseBooking, Commitments } from '../wallet/booking-ledger';
import { ParseUUIDPipe } from '@nestjs/common';
import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { InternalKeyGuard, InternalRoute, Public } from '@app/common';
import {
  BookingFundsDto,
  CreateInternalPaymentDto,
  RefundInternalPaymentDto,
} from './dto/payments.dto';
import { PaymentsService } from './payments.service';
import { BookingSettlementDto } from '../wallet/dto/booking-settlement.dto';

class SettlementQuery {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @IsUUID('all', { each: true }) ids: string[];
}
@ApiTags('Payments')
@Controller()
export class PaymentsController {
  constructor(
    private readonly paymentsService: PaymentsService,
    private ledger: BookingLedger,
    private collections: CollectionsService,
    private outcomes: OutcomesService,
  ) {}

  @InternalRoute()
  @UseGuards(InternalKeyGuard)
  @Post('internal/payments/v2/funds')
  funds(@Body() dto: Funds) {
    return this.collections.funds(dto);
  }
  @InternalRoute()
  @UseGuards(InternalKeyGuard)
  @Post('internal/payments/v2/cancel')
  cancel(@Body() dto: Cancel) {
    return this.outcomes.resolve(dto);
  }
  @InternalRoute()
  @UseGuards(InternalKeyGuard)
  @Post('internal/payments/v2/no-show')
  noShow(@Body() dto: NoShow) {
    return this.outcomes.resolve(dto);
  }
  @InternalRoute()
  @UseGuards(InternalKeyGuard)
  @Post('internal/payments/v2/reverse')
  reverse(@Body() dto: Reverse) {
    return this.outcomes.reverse(dto);
  }
  @InternalRoute()
  @UseGuards(InternalKeyGuard)
  @Post('internal/payments/settled')
  settled(@Body() dto: SettlementQuery) {
    return this.ledger.settled(dto.ids);
  }

  @ApiSecurity('internal-key')
  @InternalRoute()
  @UseGuards(InternalKeyGuard)
  @Post('internal/payments')
  @ApiOperation({ summary: 'Tạo giao dịch cho đơn, trả đường dẫn thanh toán (Internal)' })
  createPayment(@Body() dto: CreateInternalPaymentDto) {
    return this.paymentsService.createPayment(dto);
  }

  @ApiSecurity('internal-key')
  @InternalRoute()
  @UseGuards(InternalKeyGuard)
  @Post('internal/payments/booking-funds')
  bookingFunds(@Body() dto: BookingFundsDto) {
    return this.paymentsService.bookingFunds(dto);
  }

  @InternalRoute()
  @UseGuards(InternalKeyGuard)
  @Post('internal/payments/commitments')
  commitments(@Body() dto: Commitments) {
    return this.ledger.commitments(dto);
  }

  @InternalRoute()
  @UseGuards(InternalKeyGuard)
  @Post('internal/payments/close')
  close(@Body() dto: CloseBooking) {
    return this.ledger.close(dto);
  }

  @InternalRoute()
  @UseGuards(InternalKeyGuard)
  @Post('internal/payments/check/:id')
  check(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.ledger.checkCustomer(id);
  }

  @Public()
  @Post('payments/webhook/:provider')
  @ApiOperation({ summary: 'Nhận kết quả webhook từ cổng thanh toán (VNPay/MoMo)' })
  async handleWebhook(
    @Param('provider') provider: string,
    @Body() payload: Record<string, unknown>,
  ) {
    if (provider.toUpperCase() === 'PAYOS') {
      const result = await this.collections.webhook(payload);
      if (result) return result;
    }
    return this.paymentsService.handleWebhook(provider, payload);
  }

  @ApiSecurity('internal-key')
  @InternalRoute()
  @UseGuards(InternalKeyGuard)
  @Post('internal/payments/refund')
  @ApiOperation({ summary: 'Hoàn tiền cho đơn (Internal)' })
  refundPayment(@Body() dto: RefundInternalPaymentDto) {
    return this.paymentsService.refundPayment(dto);
  }

  @ApiSecurity('internal-key')
  @InternalRoute()
  @UseGuards(InternalKeyGuard)
  @Post('internal/wallet/booking-settlements')
  @ApiOperation({ summary: 'Chia doanh thu booking cho nhân viên và ví quản trị (Internal)' })
  settleBooking(@Body() dto: BookingSettlementDto) {
    return this.paymentsService.settleBooking(dto);
  }
}
