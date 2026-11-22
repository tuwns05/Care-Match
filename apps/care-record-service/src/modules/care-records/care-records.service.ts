import { Injectable, NotImplementedException } from '@nestjs/common';
import { CreateCareRecordDto, GetCareRecordsQueryDto } from './dto/care-records.dto';

@Injectable()
export class CareRecordsService {
  async createCareRecord(_dto: CreateCareRecordDto) {
    throw new NotImplementedException();
  }

  async getCareRecordsByBooking(_query: GetCareRecordsQueryDto) {
    throw new NotImplementedException();
  }
}
