import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppException } from '@app/common';
import {
  CreatePromotionDto,
  UpdatePromotionDto,
  ValidatePromotionQueryDto,
} from './dto/promotions.dto';
import { PromotionEntity } from './entities/promotion.entity';

@Injectable()
export class PromotionsService {
  constructor(
    @InjectRepository(PromotionEntity)
    private readonly promotionRepo: Repository<PromotionEntity>,
  ) {}

  async validatePromotion(query: ValidatePromotionQueryDto) {
    const code = query.code.trim().toUpperCase();
    const promo = await this.promotionRepo.findOne({ where: { code, isActive: true } });
    if (!promo) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'PROMOTION_NOT_FOUND',
        'Mã khuyến mãi không tồn tại hoặc đã ngừng áp dụng',
      );
    }

    const now = new Date();
    if (promo.startAt && now < promo.startAt) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'PROMOTION_NOT_STARTED',
        'Mã khuyến mãi chưa đến thời gian áp dụng',
      );
    }
    if (promo.endAt && now > promo.endAt) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'PROMOTION_EXPIRED',
        'Mã khuyến mãi đã hết hạn',
      );
    }

    return promo;
  }

  async createPromotion(dto: CreatePromotionDto) {
    const code = dto.code.trim().toUpperCase();
    const existing = await this.promotionRepo.findOne({ where: { code } });
    if (existing) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'PROMOTION_CODE_EXISTS',
        'Mã khuyến mãi đã tồn tại',
      );
    }

    const entity = this.promotionRepo.create({
      code,
      name: dto.name.trim(),
      discountType: dto.discountType,
      discountValue: Math.round(dto.discountValue),
      startAt: dto.startAt ? new Date(dto.startAt) : null,
      endAt: dto.endAt ? new Date(dto.endAt) : null,
      isActive: true,
    });
    return this.promotionRepo.save(entity);
  }

  async updatePromotion(id: string, dto: UpdatePromotionDto) {
    const promo = await this.promotionRepo.findOne({ where: { id } });
    if (!promo) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'PROMOTION_NOT_FOUND',
        'Không tìm thấy mã khuyến mãi',
      );
    }

    if (dto.code) {
      const code = dto.code.trim().toUpperCase();
      if (code !== promo.code) {
        const taken = await this.promotionRepo.findOne({ where: { code } });
        if (taken) {
          throw new AppException(
            HttpStatus.CONFLICT,
            'PROMOTION_CODE_EXISTS',
            'Mã khuyến mãi đã tồn tại',
          );
        }
        promo.code = code;
      }
    }

    if (dto.name !== undefined) promo.name = dto.name.trim();
    if (dto.discountType !== undefined) promo.discountType = dto.discountType;
    if (dto.discountValue !== undefined) promo.discountValue = Math.round(dto.discountValue);
    if (dto.startAt !== undefined) promo.startAt = dto.startAt ? new Date(dto.startAt) : null;
    if (dto.endAt !== undefined) promo.endAt = dto.endAt ? new Date(dto.endAt) : null;

    return this.promotionRepo.save(promo);
  }
}
