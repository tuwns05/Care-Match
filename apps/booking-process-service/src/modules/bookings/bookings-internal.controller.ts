import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { InternalKeyGuard, InternalRoute } from '@app/common';
import { BookingsService } from './bookings.service';
import { InternalPaymentResultDto } from './dto/bookings.dto';

@ApiTags('Internal - Bookings')
@ApiSecurity('internal-key')
@InternalRoute()
@UseGuards(InternalKeyGuard)
@Controller('internal/bookings')
export class BookingsInternalController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Get(':id')
  @ApiOperation({ summary: 'Thông tin tóm tắt đơn và người tham gia (Internal)' })
  getInternalBookingSummary(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.bookingsService.getInternalBookingSummary(id);
  }

  @Post(':id/payment-result')
  @ApiOperation({ summary: 'Nhận kết quả thanh toán từ Payment Service (Internal)' })
  handlePaymentResult(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: InternalPaymentResultDto,
  ) {
    return this.bookingsService.handlePaymentResult(id, dto);
  }
}
