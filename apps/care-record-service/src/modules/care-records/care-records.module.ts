import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { InternalHttpModule } from '@app/http-client';
import { BookingInternalClient } from './booking-internal.client';
import { ShiftReportsController, CareRecordsController } from './care-records.controller';
import { CareRecordsService } from './care-records.service';
import { CareRecordEntity } from './entities/care-record.entity';

@Module({
  imports: [TypeOrmModule.forFeature([CareRecordEntity]), InternalHttpModule],
  controllers: [ShiftReportsController, CareRecordsController],
  providers: [CareRecordsService, BookingInternalClient],
})
export class CareRecordsModule {}
