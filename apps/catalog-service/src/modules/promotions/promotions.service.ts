import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AppException, createPaginatedResult, PaginationQueryDto } from '@app/common';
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

  private validateDiscountAndPeriod(
    discountType: string,
    discountValue: number,
    startAt: Date | null,
    endAt: Date | null,
  ): void {
    if (discountType === 'PERCENT' && discountValue > 100) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_DISCOUNT_VALUE',
        'Phần trăm giảm giá không được vượt quá 100%',
      );
    }
    if (startAt && endAt && endAt < startAt) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_PROMOTION_PERIOD',
        'Ngày kết thúc phải sau ngày bắt đầu',
      );
    }
  }

  async listPromotions(query: PaginationQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const [items, total] = await this.promotionRepo.findAndCount({
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return createPaginatedResult(items, total, page, limit);
  }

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

    const startAt = dto.startAt ? new Date(dto.startAt) : null;
    const endAt = dto.endAt ? new Date(dto.endAt) : null;
    this.validateDiscountAndPeriod(dto.discountType, Math.round(dto.discountValue), startAt, endAt);

    const entity = this.promotionRepo.create({
      oncePerCustomer: dto.oncePerCustomer ?? false,
      code,
      name: dto.name.trim(),
      discountType: dto.discountType,
      discountValue: Math.round(dto.discountValue),
      startAt,
      endAt,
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

    const nextDiscountType = dto.discountType ?? promo.discountType;
    const nextDiscountValue =
      dto.discountValue !== undefined ? Math.round(dto.discountValue) : promo.discountValue;
    const nextStartAt =
      dto.startAt !== undefined ? (dto.startAt ? new Date(dto.startAt) : null) : promo.startAt;
    const nextEndAt =
      dto.endAt !== undefined ? (dto.endAt ? new Date(dto.endAt) : null) : promo.endAt;
    this.validateDiscountAndPeriod(nextDiscountType, nextDiscountValue, nextStartAt, nextEndAt);

    if (dto.oncePerCustomer !== undefined) promo.oncePerCustomer = dto.oncePerCustomer;
    if (dto.name !== undefined) promo.name = dto.name.trim();
    promo.discountType = nextDiscountType;
    promo.discountValue = nextDiscountValue;
    promo.startAt = nextStartAt;
    promo.endAt = nextEndAt;
    if (dto.isActive !== undefined) promo.isActive = dto.isActive;

    return this.promotionRepo.save(promo);
  }

  async hidePromotion(id: string) {
    const promo = await this.promotionRepo.findOne({ where: { id } });
    if (!promo) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'PROMOTION_NOT_FOUND',
        'Không tìm thấy mã khuyến mãi',
      );
    }
    promo.isActive = false;
    return this.promotionRepo.save(promo);
  }
}
