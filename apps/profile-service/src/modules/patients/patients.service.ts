import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppException, createPaginatedResult, PaginationQueryDto } from '@app/common';
import { CreatePatientDto, UpdatePatientDto } from './dto/patients.dto';
import { PatientEntity } from './entities/patient.entity';

@Injectable()
export class PatientsService {
  constructor(
    @InjectRepository(PatientEntity)
    private readonly patientRepo: Repository<PatientEntity>,
  ) {}

  async listMyPatients(customerId: string, query: PaginationQueryDto) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const [items, total] = await this.patientRepo.findAndCount({
      where: { customerId, isActive: true },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return createPaginatedResult(items, total, page, limit);
  }

  async createPatient(customerId: string, dto: CreatePatientDto) {
    const patient = this.patientRepo.create({
      customerId,
      fullName: dto.fullName.trim(),
      relationship: dto.relationship?.trim() || null,
      dateOfBirth: dto.dateOfBirth || null,
      gender: dto.gender || null,
      underlyingConditions: dto.underlyingConditions?.trim() || null,
      allergies: dto.allergies?.trim() || null,
      isActive: true,
    });
    return this.patientRepo.save(patient);
  }

  async getPatientById(customerId: string, id: string) {
    return this.findOwnedOrFail(customerId, id);
  }

  async updatePatient(customerId: string, id: string, dto: UpdatePatientDto) {
    const patient = await this.findOwnedOrFail(customerId, id);

    if (dto.fullName !== undefined) patient.fullName = dto.fullName.trim();
    if (dto.relationship !== undefined) patient.relationship = dto.relationship.trim() || null;
    if (dto.dateOfBirth !== undefined) patient.dateOfBirth = dto.dateOfBirth || null;
    if (dto.gender !== undefined) patient.gender = dto.gender || null;
    if (dto.underlyingConditions !== undefined) {
      patient.underlyingConditions = dto.underlyingConditions.trim() || null;
    }
    if (dto.allergies !== undefined) patient.allergies = dto.allergies.trim() || null;

    return this.patientRepo.save(patient);
  }

  async hidePatient(customerId: string, id: string) {
    const patient = await this.findOwnedOrFail(customerId, id);
    patient.isActive = false;
    return this.patientRepo.save(patient);
  }

  private async findOwnedOrFail(customerId: string, id: string): Promise<PatientEntity> {
    const patient = await this.patientRepo.findOne({ where: { id, customerId, isActive: true } });
    if (!patient) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'PATIENT_NOT_FOUND',
        'Không tìm thấy hồ sơ người được chăm sóc',
      );
    }
    return patient;
  }
}
