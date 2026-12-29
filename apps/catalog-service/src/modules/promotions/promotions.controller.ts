import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PaginationQueryDto, Roles } from '@app/common';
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

  @Roles(Role.ADMIN)
  @Get()
  @ApiOperation({ summary: 'Danh sách mã khuyến mãi (ADMIN)' })
  listPromotions(@Query() query: PaginationQueryDto) {
    return this.promotionsService.listPromotions(query);
  }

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

  @Roles(Role.ADMIN)
  @Delete(':id')
  @ApiOperation({ summary: 'Ẩn mã khuyến mãi (soft delete, ADMIN)' })
  hidePromotion(@Param('id') id: string) {
    return this.promotionsService.hidePromotion(id);
  }
}
