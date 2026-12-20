import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { InternalKeyGuard, InternalRoute, Public } from '@app/common';
import { CreateInternalPaymentDto, RefundInternalPaymentDto } from './dto/payments.dto';
import { PaymentsService } from './payments.service';
import { BookingSettlementDto } from '../wallet/dto/booking-settlement.dto';

@ApiTags('Payments')
@Controller()
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @ApiSecurity('internal-key')
  @InternalRoute()
  @UseGuards(InternalKeyGuard)
  @Post('internal/payments')
  @ApiOperation({ summary: 'Tạo giao dịch cho đơn, trả đường dẫn thanh toán (Internal)' })
  createPayment(@Body() dto: CreateInternalPaymentDto) {
    return this.paymentsService.createPayment(dto);
  }

  @Public()
  @Post('payments/webhook/:provider')
  @ApiOperation({ summary: 'Nhận kết quả webhook từ cổng thanh toán (VNPay/MoMo)' })
  handleWebhook(@Param('provider') provider: string, @Body() payload: Record<string, unknown>) {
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
