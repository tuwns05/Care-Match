import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CareRecordsController } from './care-records.controller';
import { CareRecordsService } from './care-records.service';
import { CareRecordEntity } from './entities/care-record.entity';

@Module({
  imports: [TypeOrmModule.forFeature([CareRecordEntity])],
  controllers: [CareRecordsController],
  providers: [CareRecordsService],
})
export class CareRecordsModule {}
