import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { FindOptionsWhere, Repository } from 'typeorm';
import { AppException, createPaginatedResult } from '@app/common';
import { sanitizeUser } from '../auth/auth.service';
import {
  ChangePasswordDto,
  ListUsersQueryDto,
  UpdateProfileDto,
  UpdateUserStatusDto,
} from './dto/users.dto';
import { UserEntity } from './entities/user.entity';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
  ) {}

  async getMe(userId: string) {
    const user = await this.findOrFail(userId);
    return sanitizeUser(user);
  }

  async updateMe(userId: string, dto: UpdateProfileDto) {
    const user = await this.findOrFail(userId);

    if (dto.phone && dto.phone.trim() !== user.phone) {
      const phone = dto.phone.trim();
      const taken = await this.userRepo.findOne({ where: { phone } });
      if (taken && taken.id !== user.id) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'PHONE_ALREADY_EXISTS',
          'Số điện thoại đã được sử dụng',
        );
      }
      user.phone = phone;
    }

    if (dto.fullName !== undefined) {
      user.fullName = dto.fullName.trim();
    }
    if (dto.avatarUrl !== undefined) {
      user.avatarUrl = dto.avatarUrl.trim();
    }

    const saved = await this.userRepo.save(user);
    return sanitizeUser(saved);
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.findOrFail(userId);
    const valid = await bcrypt.compare(dto.currentPassword, user.passwordHash);
    if (!valid) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_CURRENT_PASSWORD',
        'Mật khẩu hiện tại không chính xác',
      );
    }

    user.passwordHash = await bcrypt.hash(dto.newPassword, 10);
    await this.userRepo.save(user);
    return { success: true };
  }

  async listUsers(query: ListUsersQueryDto) {
    const where: FindOptionsWhere<UserEntity> = {};
    if (query.role) {
      where.role = query.role;
    }
    if (query.status) {
      where.status = query.status;
    }

    const page = query.page || 1;
    const limit = query.limit || 20;
    const [items, total] = await this.userRepo.findAndCount({
      where,
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return createPaginatedResult(items.map(sanitizeUser), total, page, limit);
  }

  async updateUserStatus(id: string, dto: UpdateUserStatusDto) {
    const user = await this.findOrFail(id);
    user.status = dto.status;
    user.statusReason = dto.reason ?? null;
    const saved = await this.userRepo.save(user);
    return sanitizeUser(saved);
  }

  private async findOrFail(id: string): Promise<UserEntity> {
    const user = await this.userRepo.findOne({ where: { id } });
    if (!user) {
      throw new AppException(HttpStatus.NOT_FOUND, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản');
    }
    return user;
  }
}
