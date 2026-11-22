import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '@app/common';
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
  listMySchedules(@Query() query: ListMySchedulesQueryDto) {
    return this.schedulesService.listMySchedules(query);
  }

  @Post()
  @ApiOperation({ summary: 'Khai ca rảnh (ngày, giờ bắt đầu, giờ kết thúc)' })
  createSchedule(@Body() dto: CreateScheduleDto) {
    return this.schedulesService.createSchedule(dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Xóa ca rảnh, chỉ khi ca còn trống' })
  deleteSchedule(@Param('id') id: string) {
    return this.schedulesService.deleteSchedule(id);
  }
}
