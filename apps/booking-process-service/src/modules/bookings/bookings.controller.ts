import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '@app/common';
import { JwtUserPayload, Role } from '@app/contracts';
import { BookingsService } from './bookings.service';
import {
  CancelBookingDto,
  CheckInOutDto,
  CreateBookingDto,
  ListBookingsQueryDto,
  RespondInvitationDto,
} from './dto/bookings.dto';

@ApiTags('Bookings')
@ApiBearerAuth('bearer')
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Roles(Role.CUSTOMER)
  @Post()
  @ApiOperation({ summary: 'Tạo đơn đặt lịch, chạy ghép cặp và bắt đầu mời nhân viên' })
  createBooking(
    @CurrentUser('sub') customerId: string,
    @Body() dto: CreateBookingDto,
    @Headers('authorization') authorizationHeader?: string,
  ) {
    return this.bookingsService.createBooking(customerId, dto, authorizationHeader);
  }

  @Roles(Role.CUSTOMER, Role.CAREGIVER, Role.ADMIN)
  @Get()
  @ApiOperation({ summary: 'Danh sách đơn đặt lịch (của mình hoặc tất cả với ADMIN)' })
  listBookings(@CurrentUser() user: JwtUserPayload, @Query() query: ListBookingsQueryDto) {
    return this.bookingsService.listBookings(user.sub, user.role, query);
  }

  @Roles(Role.CAREGIVER)
  @Get('invitations/pending')
  @ApiOperation({ summary: 'Danh sách lời mời nhận ca đang chờ phản hồi của nhân viên' })
  listPendingInvitations(@CurrentUser('sub') caregiverId: string) {
    return this.bookingsService.listPendingInvitations(caregiverId);
  }

  @Roles(Role.CUSTOMER, Role.CAREGIVER, Role.ADMIN)
  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết và trạng thái đơn đặt lịch' })
  getBookingById(
    @CurrentUser() user: JwtUserPayload,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.bookingsService.getBookingById(id, user);
  }

  @Roles(Role.CAREGIVER)
  @Post(':id/invitation/respond')
  @ApiOperation({ summary: 'Nhân viên nhận hoặc từ chối lời mời nhận ca' })
  respondToInvitation(
    @CurrentUser('sub') caregiverId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RespondInvitationDto,
  ) {
    return this.bookingsService.respondToInvitation(id, caregiverId, dto);
  }

  @Roles(Role.CUSTOMER)
  @Post(':id/payment-url')
  @ApiOperation({ summary: 'Khách hàng lấy đường dẫn thanh toán cho đơn' })
  getPaymentUrl(
    @CurrentUser('sub') customerId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.bookingsService.getPaymentUrl(id, customerId);
  }

  @Roles(Role.CUSTOMER, Role.CAREGIVER)
  @Post(':id/cancel')
  @ApiOperation({ summary: 'Hủy đơn đặt lịch' })
  cancelBooking(
    @CurrentUser() user: JwtUserPayload,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CancelBookingDto,
  ) {
    return this.bookingsService.cancelBooking(id, user, dto);
  }

  @Roles(Role.CAREGIVER)
  @Post(':id/check-in')
  @ApiOperation({ summary: 'Nhân viên bắt đầu ca chăm sóc (check-in)' })
  checkIn(
    @CurrentUser('sub') caregiverId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CheckInOutDto,
  ) {
    return this.bookingsService.checkIn(id, caregiverId, dto);
  }

  @Roles(Role.CAREGIVER)
  @Post(':id/check-out')
  @ApiOperation({ summary: 'Nhân viên kết thúc ca chăm sóc (check-out)' })
  checkOut(
    @CurrentUser('sub') caregiverId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CheckInOutDto,
  ) {
    return this.bookingsService.checkOut(id, caregiverId, dto);
  }
}
