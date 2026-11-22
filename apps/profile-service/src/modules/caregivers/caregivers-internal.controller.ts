import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { InternalKeyGuard, InternalRoute } from '@app/common';
import { CaregiversService } from './caregivers.service';
import { CaregiverIndexFeedQueryDto } from './dto/caregivers.dto';

@ApiTags('Internal - Caregivers')
@ApiSecurity('internal-key')
@InternalRoute()
@UseGuards(InternalKeyGuard)
@Controller('internal/caregivers')
export class CaregiversInternalController {
  constructor(private readonly caregiversService: CaregiversService) {}

  @Get('index-feed')
  @ApiOperation({
    summary: 'Hồ sơ nhân viên đã thay đổi từ một mốc thời gian để đồng bộ sang Qdrant',
  })
  getIndexFeed(@Query() query: CaregiverIndexFeedQueryDto) {
    return this.caregiversService.getIndexFeed(query);
  }
}
