import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '@app/common';
import { Role } from '@app/contracts';
import { ReportSummaryQueryDto } from './dto/reports.dto';
import { ReportsService } from './reports.service';

@ApiTags('Reports')
@ApiBearerAuth('bearer')
@Roles(Role.ADMIN)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('summary')
  @ApiOperation({ summary: 'Thống kê doanh thu và số đơn đặt lịch (ADMIN)' })
  getSummary(@Query() query: ReportSummaryQueryDto) {
    return this.reportsService.getSummary(query);
  }
}
