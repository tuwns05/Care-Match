import { BillingAction } from './dto/bookings.dto';
import { BillingService } from './billing.service';
import { ScheduledBoardService } from './scheduled-board.service';
import { ScheduledActionsService, ScheduledAction } from './scheduled-actions.service';
import { BookingRules } from './scheduled.policy';
import { Header } from '@nestjs/common';
import { SessionKey } from './work-session.service';
import { JourneyService } from './journey.service';
import { ShiftService, Report, Template, Decision } from './shift.service';
import { AttendanceService } from './attendance.service';
import { Preferences } from './dispatch.policy';
import { DispatchService } from './dispatch.service';
import { map } from 'rxjs';
import {
  NestInterceptor,
  UseInterceptors,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '@app/common';
import { JwtUserPayload, Role } from '@app/contracts';
import { BookingsService } from './bookings.service';
import {
  ArrivalDto,
  CancelBookingDto,
  CheckInOutDto,
  CreateBookingDto,
  SearchChoice,
  ListBookingsQueryDto,
  RespondInvitationDto,
} from './dto/bookings.dto';

// Dispatch contains other caregivers' IDs and internal ranking state.
function publicResult(value: unknown, customer = false): unknown {
  if (Array.isArray(value)) return value.map((item) => publicResult(item, customer));
  if (!value || typeof value !== 'object' || value instanceof Date) return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (key === 'shift' && item) {
      const { fields, report, early, approved, gps } = item;
      out[key] = { fields, report, early, approved, gps };
      continue;
    }
    if (!customer && ['payUrl', 'debtConsent'].includes(key)) continue;
    if (['candidateIds', 'arrivalGps', 'departureMeters'].includes(key)) continue;
    if (key === 'dispatch' && item) {
      const { deadline, next, open, replacing } = item;
      const instant = item.instant;
      out[key] = {
        deadline,
        next,
        open,
        replacing,
        scheduled: item.scheduled
          ? { ...item.scheduled, count: item.starts?.length ?? 1, exclusive: !!item.direct }
          : undefined,
        instant: instant
          ? {
              phase: instant.phase,
              asap: instant.asap,
              routed: instant.routed,
              departure: instant.departure
                ? {
                    auto: instant.departure.auto,
                    from: instant.departure.from,
                    started: instant.departure.started,
                  }
                : undefined,
            }
          : undefined,
      };
    } else out[key] = publicResult(item, customer);
  }
  return out;
}
const bookingResponse: NestInterceptor = {
  intercept: (ctx, next) =>
    next
      .handle()
      .pipe(
        map((item) =>
          publicResult(item, ctx.switchToHttp().getRequest().user?.role === Role.CUSTOMER),
        ),
      ),
};
@UseInterceptors(bookingResponse)
@ApiTags('Bookings')
@ApiBearerAuth('bearer')
@Controller('bookings')
export class BookingsController {
  constructor(
    private billing: BillingService,
    private board: ScheduledBoardService,
    private scheduledActions: ScheduledActionsService,
    private journeys: JourneyService,
    private shifts: ShiftService,
    private readonly bookingsService: BookingsService,
    private readonly dispatch: DispatchService,
    private readonly attendance: AttendanceService,
  ) {}

  @Roles(Role.ADMIN)
  @Get('billing-reports')
  reports() {
    return this.billing.reports();
  }
  @Roles(Role.CUSTOMER)
  @Post('quote')
  quote(@Body() dto: CreateBookingDto, @Headers('authorization') header: string) {
    return this.bookingsService.quote(dto, header);
  }
  @Roles(Role.CUSTOMER, Role.CAREGIVER)
  @Post(':id/billing')
  bill(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('sub') user: string,
    @Body() dto: BillingAction,
  ) {
    return this.billing.act(id, user, dto.action);
  }
  @Roles(Role.CUSTOMER, Role.CAREGIVER, Role.ADMIN)
  @Get('rules')
  rules() {
    return this.board.rules();
  }
  @Roles(Role.ADMIN)
  @Post('rules')
  configureBoard(@CurrentUser('sub') id: string, @Body() settings: BookingRules) {
    return this.board.rules(id, settings);
  }
  @Roles(Role.CAREGIVER)
  @Get('scheduled/offers')
  offers(@CurrentUser('sub') id: string, @Query() query: Record<string, string>) {
    return this.board.offers(id, query);
  }
  @Roles(Role.CUSTOMER, Role.CAREGIVER)
  @Post(':id/scheduled-action')
  act(
    @CurrentUser() user: JwtUserPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ScheduledAction,
  ) {
    return this.scheduledActions.act(id, user.sub, user.role, dto);
  }
  @Roles(Role.CUSTOMER)
  @Post(':id/search-choice')
  choice(
    @CurrentUser('sub') customer: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SearchChoice,
  ) {
    return this.dispatch.run(id, undefined, { customer, dto });
  }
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

  @Roles(Role.CUSTOMER)
  @Post(':id/wait')
  wait(@CurrentUser('sub') user: string, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.attendance.act(id, user, 'wait');
  }
  @Roles(Role.CUSTOMER)
  @Post(':id/replace')
  replace(@CurrentUser('sub') user: string, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.attendance.act(id, user, 'replace');
  }
  @Roles(Role.CAREGIVER)
  @Post(':id/customer-absent')
  absent(@CurrentUser('sub') user: string, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.attendance.act(id, user, 'absent');
  }
  @Roles(Role.ADMIN)
  @Get('incidents')
  incidents() {
    return this.attendance.incidents();
  }
  @Roles(Role.ADMIN)
  @Post('incidents/:id/:cg/waive')
  waive(
    @CurrentUser('sub') admin: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('cg', new ParseUUIDPipe()) cg: string,
  ) {
    return this.attendance.waive(admin, id, cg);
  }

  @Roles(Role.CUSTOMER)
  @Get('favorites')
  favorites(@CurrentUser('sub') customer: string) {
    return this.bookingsService.favorites(customer);
  }

  @Roles(Role.CUSTOMER)
  @Post('favorites/:id/:action')
  async favorite(
    @CurrentUser('sub') customer: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('action') action: string,
  ) {
    await this.dispatch.favorite(customer, id, action === 'add');
    return this.bookingsService.favorites(customer);
  }

  @Roles(Role.CUSTOMER)
  @Get('favorites/:id/free')
  free(@CurrentUser('sub') customer: string, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.dispatch.free(customer, id);
  }

  @Roles(Role.CAREGIVER)
  @Get('preferences')
  preferences(@CurrentUser('sub') id: string) {
    return this.dispatch.preferences(id);
  }

  @Roles(Role.CAREGIVER)
  @Post('preferences')
  savePreferences(@CurrentUser('sub') id: string, @Body() dto: Preferences) {
    return this.dispatch.preferences(id, dto);
  }

  @Roles(Role.CAREGIVER)
  @Get('invitations/pending')
  @ApiOperation({ summary: 'Danh sách lời mời nhận ca đang chờ phản hồi của nhân viên' })
  listPendingInvitations(@CurrentUser('sub') caregiverId: string) {
    return this.bookingsService.listPendingInvitations(caregiverId);
  }

  @Roles(Role.CUSTOMER, Role.CAREGIVER, Role.ADMIN)
  @Post(':id/decision')
  decide(
    @CurrentUser() user: JwtUserPayload,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: Decision,
  ) {
    return this.shifts.decide(id, user, dto);
  }
  @Roles(Role.ADMIN)
  @Get('shift/reviews')
  reviews() {
    return this.shifts.reviews();
  }
  @Roles(Role.ADMIN)
  @Get('template/:id')
  template(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.shifts.template(id);
  }
  @Roles(Role.ADMIN)
  @Post('template/:id')
  configure(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: Template) {
    return this.shifts.template(id, dto);
  }
  @Roles(Role.CAREGIVER)
  @Post(':id/report')
  report(
    @CurrentUser('sub') cg: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: Report,
  ) {
    return this.shifts.report(id, cg, dto);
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
  @Post(':id/depart')
  depart(
    @CurrentUser('sub') cg: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SessionKey,
  ) {
    return this.journeys.depart(id, cg, dto.session);
  }
  @Roles(Role.CUSTOMER)
  @Header('Cache-Control', 'private, no-store')
  @Get(':id/journey')
  journey(@CurrentUser('sub') customer: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.journeys.track(id, customer);
  }
  @Roles(Role.CAREGIVER)
  @Post(':id/arrive')
  @ApiOperation({ summary: 'Xác minh vị trí trước khi bắt đầu ca' })
  arrive(
    @CurrentUser('sub') caregiverId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ArrivalDto,
  ) {
    return this.bookingsService.arrive(id, caregiverId, dto);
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
