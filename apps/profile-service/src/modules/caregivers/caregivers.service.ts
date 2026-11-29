import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, MoreThanOrEqual, Repository } from 'typeorm';
import { AppException, createPaginatedResult } from '@app/common';
import { CaregiverStatus, JwtUserPayload, Role } from '@app/contracts';
import {
  ApproveCaregiverDto,
  CaregiverIndexFeedQueryDto,
  CreateCaregiverProfileDto,
  ListCaregiversQueryDto,
  UpdateCaregiverProfileDto,
} from './dto/caregivers.dto';
import { CaregiverEntity } from './entities/caregiver.entity';

@Injectable()
export class CaregiversService {
  constructor(
    @InjectRepository(CaregiverEntity)
    private readonly caregiverRepo: Repository<CaregiverEntity>,
  ) {}

  async createMyProfile(userId: string, dto: CreateCaregiverProfileDto) {
    const existing = await this.caregiverRepo.findOne({ where: { userId } });
    if (existing) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'CAREGIVER_PROFILE_EXISTS',
        'Tài khoản này đã có hồ sơ nhân viên chăm sóc',
      );
    }

    const caregiver = this.caregiverRepo.create({
      userId,
      major: dto.major,
      department: dto.department.trim(),
      experienceYears: dto.experienceYears,
      skillsDescription: dto.skillsDescription.trim(),
      certificates: dto.certificates || [],
      baseAddress: dto.baseAddress.trim(),
      baseLat: dto.baseLat,
      baseLon: dto.baseLon,
      status: CaregiverStatus.PENDING,
    });
    return this.caregiverRepo.save(caregiver);
  }

  async getMyProfile(userId: string) {
    const caregiver = await this.caregiverRepo.findOne({ where: { userId } });
    if (!caregiver) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'CAREGIVER_PROFILE_NOT_FOUND',
        'Bạn chưa tạo hồ sơ nhân viên chăm sóc',
      );
    }
    return caregiver;
  }

  async updateMyProfile(userId: string, dto: UpdateCaregiverProfileDto) {
    const caregiver = await this.getMyProfile(userId);

    if (dto.major !== undefined) caregiver.major = dto.major;
    if (dto.department !== undefined) caregiver.department = dto.department.trim();
    if (dto.experienceYears !== undefined) caregiver.experienceYears = dto.experienceYears;
    if (dto.skillsDescription !== undefined) {
      caregiver.skillsDescription = dto.skillsDescription.trim();
    }
    if (dto.certificates !== undefined) caregiver.certificates = dto.certificates;
    if (dto.baseAddress !== undefined) caregiver.baseAddress = dto.baseAddress.trim();
    if (dto.baseLat !== undefined) caregiver.baseLat = dto.baseLat;
    if (dto.baseLon !== undefined) caregiver.baseLon = dto.baseLon;

    return this.caregiverRepo.save(caregiver);
  }

  async listCaregivers(query: ListCaregiversQueryDto, currentUser?: JwtUserPayload) {
    const where: FindOptionsWhere<CaregiverEntity> = {};
    if (query.specialty) {
      where.major = query.specialty;
    }

    if (currentUser?.role === Role.ADMIN) {
      if (query.status) {
        where.status = query.status;
      }
    } else {
      where.status = CaregiverStatus.APPROVED;
    }

    const page = query.page || 1;
    const limit = query.limit || 20;
    const [items, total] = await this.caregiverRepo.findAndCount({
      where,
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return createPaginatedResult(items, total, page, limit);
  }

  async getCaregiverById(id: string) {
    const caregiver = await this.caregiverRepo.findOne({ where: { id } });
    if (!caregiver) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'CAREGIVER_NOT_FOUND',
        'Không tìm thấy hồ sơ nhân viên chăm sóc',
      );
    }
    return caregiver;
  }

  async approveCaregiver(id: string, dto: ApproveCaregiverDto) {
    const caregiver = await this.getCaregiverById(id);
    caregiver.status = dto.status;
    caregiver.approvalReason = dto.reason?.trim() || null;
    return this.caregiverRepo.save(caregiver);
  }

  async getIndexFeed(query: CaregiverIndexFeedQueryDto) {
    const where: FindOptionsWhere<CaregiverEntity> = {
      status: CaregiverStatus.APPROVED,
    };
    if (query.updatedSince) {
      const since = new Date(query.updatedSince);
      if (!Number.isNaN(since.getTime())) {
        where.updatedAt = MoreThanOrEqual(since);
      }
    }

    const items = await this.caregiverRepo.find({
      where,
      order: { updatedAt: 'ASC' },
    });
    return { items, count: items.length };
  }
}
