import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { InternalKeyGuard, InternalRoute } from '@app/common';
import { UsersService } from './users.service';

@ApiTags('Internal - Users')
@ApiSecurity('internal-key')
@InternalRoute()
@UseGuards(InternalKeyGuard)
@Controller('internal/users')
export class UsersInternalController {
  constructor(private readonly usersService: UsersService) {}

  @Get(':id')
  @ApiOperation({
    summary: 'Lấy thông tin cơ bản (họ tên, vai trò, trạng thái) của tài khoản cho service nội bộ',
  })
  async getUserSummary(@Param('id') id: string) {
    const user = await this.usersService.getMe(id);
    return {
      id: user.id,
      fullName: user.fullName,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      role: user.role,
      status: user.status,
    };
  }
}
