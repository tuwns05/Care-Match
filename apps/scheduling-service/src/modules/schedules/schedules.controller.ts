import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '@app/common';
import { Role } from '@app/contracts';
import { CreateScheduleDto, ListMySchedulesQueryDto } from './dto/schedules.dto';
import { SchedulesService } from './schedules.service';

@ApiTags('Schedules')
@ApiBearerAuth('bearer')
@Roles(Role.CAREGIVER)
@Controller('schedules')
export class SchedulesController {
  constructor(private readonly schedulesService: SchedulesService) {}

  @Get('me')
  @ApiOperation({ summary: 'Xem lịch làm việc của mình (CAREGIVER)' })
  listMySchedules(
    @CurrentUser('sub') caregiverId: string,
    @Query() query: ListMySchedulesQueryDto,
  ) {
    return this.schedulesService.listMySchedules(caregiverId, query);
  }

  @Post()
  @ApiOperation({ summary: 'Khai ca rảnh (ngày, giờ bắt đầu, giờ kết thúc)' })
  createSchedule(@CurrentUser('sub') caregiverId: string, @Body() dto: CreateScheduleDto) {
    return this.schedulesService.createSchedule(caregiverId, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Xóa ca rảnh, chỉ khi ca còn trống' })
  deleteSchedule(
    @CurrentUser('sub') caregiverId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.schedulesService.deleteSchedule(caregiverId, id);
  }
}
