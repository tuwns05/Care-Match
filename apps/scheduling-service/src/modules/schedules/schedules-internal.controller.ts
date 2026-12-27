import {
  Param,
  ParseUUIDPipe,
  Body,
  Controller,
  Get,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { InternalKeyGuard, InternalRoute } from '@app/common';
import {
  AssignSlotsDto,
  AvailableCaregiversQueryDto,
  BookingSlotLockDto,
  HoldScheduleDto,
} from './dto/schedules.dto';
import { SchedulesService } from './schedules.service';

@ApiTags('Internal - Schedules')
@ApiSecurity('internal-key')
@InternalRoute()
@UseGuards(InternalKeyGuard)
@Controller('internal/schedules')
export class SchedulesInternalController {
  constructor(private readonly schedulesService: SchedulesService) {}

  @Get('available-caregivers')
  @ApiOperation({ summary: 'Danh sách caregiver_id có ca trống trong khung giờ' })
  getAvailableCaregivers(@Query() query: AvailableCaregiversQueryDto) {
    return this.schedulesService.getAvailableCaregivers(query);
  }

  @Post('assign')
  assign(@Body() dto: AssignSlotsDto) {
    return this.schedulesService.assign(dto);
  }

  @Get('free/:id')
  free(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.schedulesService.free(id);
  }

  @Post('hold')
  @ApiOperation({ summary: 'Giữ ca theo mã đơn (khóa Redis 90s); trả mã ca hoặc 409' })
  holdSchedule(@Body() dto: HoldScheduleDto) {
    return this.schedulesService.holdSchedule(dto);
  }

  @Post('extend')
  @ApiOperation({ summary: 'Gia hạn khóa ca lên 600s theo mã đơn khi chờ thanh toán' })
  extendScheduleHold(@Body() dto: BookingSlotLockDto) {
    return this.schedulesService.extendScheduleHold(dto);
  }

  @Post('release')
  @ApiOperation({ summary: 'Trả ca về trống theo mã đơn' })
  releaseScheduleHold(@Body() dto: BookingSlotLockDto) {
    return this.schedulesService.releaseScheduleHold(dto);
  }

  @Post('confirm')
  @ApiOperation({ summary: 'Chốt ca đã đặt theo mã đơn sau khi thanh toán thành công' })
  confirmSchedule(@Body() dto: BookingSlotLockDto) {
    return this.schedulesService.confirmSchedule(dto);
  }
}
