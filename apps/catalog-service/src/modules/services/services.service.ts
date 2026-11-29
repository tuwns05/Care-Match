import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppException, createPaginatedResult, PaginationQueryDto } from '@app/common';
import { CreateServiceDto, UpdateServiceDto } from './dto/services.dto';
import { ServiceEntity } from './entities/service.entity';

@Injectable()
export class ServicesService {
  constructor(
    @InjectRepository(ServiceEntity)
    private readonly serviceRepo: Repository<ServiceEntity>,
  ) {}

  async listServices(query: PaginationQueryDto) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const [items, total] = await this.serviceRepo.findAndCount({
      where: { isActive: true },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return createPaginatedResult(items, total, page, limit);
  }

  async getServiceById(id: string) {
    return this.findOrFail(id);
  }

  async createService(dto: CreateServiceDto) {
    const code = dto.code.trim().toUpperCase();
    const existing = await this.serviceRepo.findOne({ where: { code } });
    if (existing) {
      throw new AppException(HttpStatus.CONFLICT, 'SERVICE_CODE_EXISTS', 'Mã dịch vụ đã tồn tại');
    }

    const entity = this.serviceRepo.create({
      code,
      name: dto.name.trim(),
      description: dto.description?.trim() || null,
      requiredCertCode: dto.requiredCertCode.trim().toUpperCase(),
      unitPrice: Math.round(dto.unitPrice),
      unitType: dto.unitType || 'HOUR',
      minDurationHours: dto.minDurationHours ?? 1,
      isActive: true,
    });
    return this.serviceRepo.save(entity);
  }

  async updateService(id: string, dto: UpdateServiceDto) {
    const service = await this.findOrFail(id);

    if (dto.code) {
      const code = dto.code.trim().toUpperCase();
      if (code !== service.code) {
        const taken = await this.serviceRepo.findOne({ where: { code } });
        if (taken) {
          throw new AppException(
            HttpStatus.CONFLICT,
            'SERVICE_CODE_EXISTS',
            'Mã dịch vụ đã tồn tại',
          );
        }
        service.code = code;
      }
    }

    if (dto.name !== undefined) service.name = dto.name.trim();
    if (dto.description !== undefined) service.description = dto.description.trim();
    if (dto.requiredCertCode !== undefined) {
      service.requiredCertCode = dto.requiredCertCode.trim().toUpperCase();
    }
    if (dto.unitPrice !== undefined) service.unitPrice = Math.round(dto.unitPrice);
    if (dto.unitType !== undefined) service.unitType = dto.unitType;
    if (dto.minDurationHours !== undefined) service.minDurationHours = dto.minDurationHours;

    return this.serviceRepo.save(service);
  }

  async hideService(id: string) {
    const service = await this.findOrFail(id);
    service.isActive = false;
    return this.serviceRepo.save(service);
  }

  private async findOrFail(id: string): Promise<ServiceEntity> {
    const service = await this.serviceRepo.findOne({ where: { id } });
    if (!service) {
      throw new AppException(HttpStatus.NOT_FOUND, 'SERVICE_NOT_FOUND', 'Không tìm thấy dịch vụ');
    }
    return service;
  }
}
