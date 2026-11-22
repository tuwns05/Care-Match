import { Injectable, NotImplementedException } from '@nestjs/common';
import { ReportSummaryQueryDto } from './dto/reports.dto';

@Injectable()
export class ReportsService {
  async getSummary(_query: ReportSummaryQueryDto) {
    throw new NotImplementedException();
  }
}
