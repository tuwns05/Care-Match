import { Injectable, NotImplementedException } from '@nestjs/common';
import { PaginationQueryDto } from '@app/common';
import { CreateServiceDto, UpdateServiceDto } from './dto/services.dto';

@Injectable()
export class ServicesService {
  async listServices(_query: PaginationQueryDto) {
    throw new NotImplementedException();
  }

  async getServiceById(_id: string) {
    throw new NotImplementedException();
  }

  async createService(_dto: CreateServiceDto) {
    throw new NotImplementedException();
  }

  async updateService(_id: string, _dto: UpdateServiceDto) {
    throw new NotImplementedException();
  }

  async hideService(_id: string) {
    throw new NotImplementedException();
  }
}
