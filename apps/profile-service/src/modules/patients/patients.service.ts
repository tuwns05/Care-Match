import { Injectable, NotImplementedException } from '@nestjs/common';
import { PaginationQueryDto } from '@app/common';
import { CreatePatientDto, UpdatePatientDto } from './dto/patients.dto';

@Injectable()
export class PatientsService {
  async listMyPatients(_query: PaginationQueryDto) {
    throw new NotImplementedException();
  }

  async createPatient(_dto: CreatePatientDto) {
    throw new NotImplementedException();
  }

  async getPatientById(_id: string) {
    throw new NotImplementedException();
  }

  async updatePatient(_id: string, _dto: UpdatePatientDto) {
    throw new NotImplementedException();
  }

  async hidePatient(_id: string) {
    throw new NotImplementedException();
  }
}
