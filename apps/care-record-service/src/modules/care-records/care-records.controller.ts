import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '@app/common';
import { JwtUserPayload, Role } from '@app/contracts';
import { CareRecordsService } from './care-records.service';
import { CreateCareRecordDto, GetCareRecordsQueryDto } from './dto/care-records.dto';

@ApiTags('Care Records')
@ApiBearerAuth('bearer')
@Controller('care-records')
export class CareRecordsController {
  constructor(private readonly careRecordsService: CareRecordsService) {}

  @Roles(Role.CAREGIVER)
  @Post()
  @ApiOperation({ summary: 'Ghi chỉ số sinh tồn và ghi chú trong ca chăm sóc (CAREGIVER)' })
  createCareRecord(@CurrentUser('sub') caregiverId: string, @Body() dto: CreateCareRecordDto) {
    return this.careRecordsService.createCareRecord(caregiverId, dto);
  }

  @Roles(Role.CUSTOMER, Role.CAREGIVER, Role.ADMIN)
  @Get()
  @ApiOperation({ summary: 'Xem hồ sơ chăm sóc của đơn đặt lịch' })
  getCareRecordsByBooking(
    @CurrentUser() user: JwtUserPayload,
    @Query() query: GetCareRecordsQueryDto,
  ) {
    return this.careRecordsService.getCareRecordsByBooking(user, query);
  }
}
