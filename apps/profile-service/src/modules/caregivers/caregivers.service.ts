import { Injectable, NotImplementedException } from '@nestjs/common';
import {
  ApproveCaregiverDto,
  CaregiverIndexFeedQueryDto,
  CreateCaregiverProfileDto,
  ListCaregiversQueryDto,
  UpdateCaregiverProfileDto,
} from './dto/caregivers.dto';

@Injectable()
export class CaregiversService {
  async createMyProfile(_dto: CreateCaregiverProfileDto) {
    throw new NotImplementedException();
  }

  async getMyProfile() {
    throw new NotImplementedException();
  }

  async updateMyProfile(_dto: UpdateCaregiverProfileDto) {
    throw new NotImplementedException();
  }

  async listCaregivers(_query: ListCaregiversQueryDto) {
    throw new NotImplementedException();
  }

  async getCaregiverById(_id: string) {
    throw new NotImplementedException();
  }

  async approveCaregiver(_id: string, _dto: ApproveCaregiverDto) {
    throw new NotImplementedException();
  }

  async getIndexFeed(_query: CaregiverIndexFeedQueryDto) {
    throw new NotImplementedException();
  }
}
