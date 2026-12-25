import { HttpStatus } from '@nestjs/common';
import { Repository } from 'typeorm';
import { AppException } from '@app/common';
import { PromotionEntity } from './entities/promotion.entity';
import { PromotionsService } from './promotions.service';

describe('PromotionsService', () => {
  let promoRepo: {
    findAndCount: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let service: PromotionsService;

  beforeEach(() => {
    promoRepo = {
      findAndCount: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn((input) => ({ id: 'promo-1', ...input })),
      save: jest.fn(async (entity) => entity),
    };
    service = new PromotionsService(promoRepo as unknown as Repository<PromotionEntity>);
  });

  it('lists promotions with pagination ordered by createdAt DESC', async () => {
    const items = [{ id: 'p-1', code: 'WELCOME50K', isActive: true }] as PromotionEntity[];
    promoRepo.findAndCount.mockResolvedValue([items, 1]);

    const result = await service.listPromotions({ page: 2, limit: 10 });

    expect(promoRepo.findAndCount).toHaveBeenCalledWith({
      order: { createdAt: 'DESC' },
      skip: 10,
      take: 10,
    });
    expect(result).toEqual({ items, total: 1, page: 2, limit: 10 });
  });

  it('creates promotion with uppercased code and validates discount/period', async () => {
    promoRepo.findOne.mockResolvedValue(null);
    const created = await service.createPromotion({
      code: ' care15 ',
      name: 'Giảm 15%',
      discountType: 'PERCENT',
      discountValue: 15,
      startAt: '2026-01-01',
      endAt: '2026-12-31',
    });

    expect(created).toMatchObject({
      code: 'CARE15',
      name: 'Giảm 15%',
      discountType: 'PERCENT',
      discountValue: 15,
      isActive: true,
    });

    await expect(
      service.createPromotion({
        code: 'OVER100',
        name: 'Lỗi',
        discountType: 'PERCENT',
        discountValue: 120,
      }),
    ).rejects.toMatchObject({ status: HttpStatus.BAD_REQUEST });

    await expect(
      service.createPromotion({
        code: 'BADDATE',
        name: 'Lỗi ngày',
        discountType: 'FIXED',
        discountValue: 10000,
        startAt: '2026-12-31',
        endAt: '2026-01-01',
      }),
    ).rejects.toMatchObject({ status: HttpStatus.BAD_REQUEST });
  });

  it('rejects duplicate promotion code on create', async () => {
    promoRepo.findOne.mockResolvedValue({ id: 'existing', code: 'DUP' });

    await expect(
      service.createPromotion({
        code: 'dup',
        name: 'Trùng mã',
        discountType: 'FIXED',
        discountValue: 20000,
      }),
    ).rejects.toBeInstanceOf(AppException);
  });

  it('updates and restores a hidden promotion', async () => {
    const existing = {
      id: 'p-1',
      code: 'OLD',
      name: 'Cũ',
      discountType: 'FIXED',
      discountValue: 20000,
      startAt: null,
      endAt: null,
      isActive: false,
    } as PromotionEntity;
    promoRepo.findOne.mockResolvedValueOnce(existing).mockResolvedValueOnce(null);

    const updated = await service.updatePromotion('p-1', {
      code: 'new50k',
      name: 'Mới 50K',
      discountValue: 50000,
      isActive: true,
    });

    expect(updated).toMatchObject({
      code: 'NEW50K',
      name: 'Mới 50K',
      discountValue: 50000,
      isActive: true,
    });
  });

  it('soft-deletes promotion and throws 404 when missing', async () => {
    const existing = { id: 'p-1', isActive: true } as PromotionEntity;
    promoRepo.findOne.mockResolvedValueOnce(existing);

    const hidden = await service.hidePromotion('p-1');
    expect(hidden.isActive).toBe(false);

    promoRepo.findOne.mockResolvedValueOnce(null);
    await expect(service.hidePromotion('missing')).rejects.toMatchObject({
      status: HttpStatus.NOT_FOUND,
    });
  });
});
