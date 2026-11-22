import { Injectable, NotImplementedException } from '@nestjs/common';
import {
  AvailableCaregiversQueryDto,
  BookingSlotLockDto,
  CreateScheduleDto,
  HoldScheduleDto,
  ListMySchedulesQueryDto,
} from './dto/schedules.dto';

@Injectable()
export class SchedulesService {
  async listMySchedules(_query: ListMySchedulesQueryDto) {
    throw new NotImplementedException();
  }

  async createSchedule(_dto: CreateScheduleDto) {
    throw new NotImplementedException();
  }

  async deleteSchedule(_id: string) {
    throw new NotImplementedException();
  }

  async getAvailableCaregivers(_query: AvailableCaregiversQueryDto) {
    throw new NotImplementedException();
  }

  async holdSchedule(_dto: HoldScheduleDto) {
    throw new NotImplementedException();
  }

  async extendScheduleHold(_dto: BookingSlotLockDto) {
    throw new NotImplementedException();
  }

  async releaseScheduleHold(_dto: BookingSlotLockDto) {
    throw new NotImplementedException();
  }

  async confirmSchedule(_dto: BookingSlotLockDto) {
    throw new NotImplementedException();
  }
}
