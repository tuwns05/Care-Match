import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleEntity } from './entities/schedule.entity';
import { SchedulesInternalController } from './schedules-internal.controller';
import { SchedulesController } from './schedules.controller';
import { SchedulesService } from './schedules.service';

@Module({
  imports: [TypeOrmModule.forFeature([ScheduleEntity])],
  controllers: [SchedulesController, SchedulesInternalController],
  providers: [SchedulesService],
})
export class SchedulesModule {}
