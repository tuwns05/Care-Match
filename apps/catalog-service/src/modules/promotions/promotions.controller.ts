import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '@app/common';
import { Role } from '@app/contracts';
import {
  CreatePromotionDto,
  UpdatePromotionDto,
  ValidatePromotionQueryDto,
} from './dto/promotions.dto';
import { PromotionsService } from './promotions.service';

@ApiTags('Promotions')
@ApiBearerAuth('bearer')
@Controller('promotions')
export class PromotionsController {
  constructor(private readonly promotionsService: PromotionsService) {}

  @Roles(Role.CUSTOMER)
  @Get('validate')
  @ApiOperation({ summary: 'Kiểm tra mã khuyến mãi (CUSTOMER)' })
  validatePromotion(@Query() query: ValidatePromotionQueryDto) {
    return this.promotionsService.validatePromotion(query);
  }

  @Roles(Role.ADMIN)
  @Post()
  @ApiOperation({ summary: 'Tạo mã khuyến mãi (ADMIN)' })
  createPromotion(@Body() dto: CreatePromotionDto) {
    return this.promotionsService.createPromotion(dto);
  }

  @Roles(Role.ADMIN)
  @Patch(':id')
  @ApiOperation({ summary: 'Cập nhật mã khuyến mãi (ADMIN)' })
  updatePromotion(@Param('id') id: string, @Body() dto: UpdatePromotionDto) {
    return this.promotionsService.updatePromotion(id, dto);
  }
}
