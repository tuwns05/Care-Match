import { Injectable, NotImplementedException } from '@nestjs/common';
import {
  CreatePromotionDto,
  UpdatePromotionDto,
  ValidatePromotionQueryDto,
} from './dto/promotions.dto';

@Injectable()
export class PromotionsService {
  async validatePromotion(_query: ValidatePromotionQueryDto) {
    throw new NotImplementedException();
  }

  async createPromotion(_dto: CreatePromotionDto) {
    throw new NotImplementedException();
  }

  async updatePromotion(_id: string, _dto: UpdatePromotionDto) {
    throw new NotImplementedException();
  }
}
