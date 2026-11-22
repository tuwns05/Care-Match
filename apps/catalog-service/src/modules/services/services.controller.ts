import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PaginationQueryDto, Public, Roles } from '@app/common';
import { Role } from '@app/contracts';
import { CreateServiceDto, UpdateServiceDto } from './dto/services.dto';
import { ServicesService } from './services.service';

@ApiTags('Services')
@Controller('services')
export class ServicesController {
  constructor(private readonly servicesService: ServicesService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Danh sách dịch vụ đang mở' })
  listServices(@Query() query: PaginationQueryDto) {
    return this.servicesService.listServices(query);
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết dịch vụ (giá, chứng chỉ yêu cầu, quy tắc hủy)' })
  getServiceById(@Param('id') id: string) {
    return this.servicesService.getServiceById(id);
  }

  @ApiBearerAuth('bearer')
  @Roles(Role.ADMIN)
  @Post()
  @ApiOperation({ summary: 'Tạo dịch vụ mới (ADMIN)' })
  createService(@Body() dto: CreateServiceDto) {
    return this.servicesService.createService(dto);
  }

  @ApiBearerAuth('bearer')
  @Roles(Role.ADMIN)
  @Patch(':id')
  @ApiOperation({ summary: 'Sửa dịch vụ (ADMIN)' })
  updateService(@Param('id') id: string, @Body() dto: UpdateServiceDto) {
    return this.servicesService.updateService(id, dto);
  }

  @ApiBearerAuth('bearer')
  @Roles(Role.ADMIN)
  @Delete(':id')
  @ApiOperation({ summary: 'Ẩn dịch vụ (ADMIN)' })
  hideService(@Param('id') id: string) {
    return this.servicesService.hideService(id);
  }
}
