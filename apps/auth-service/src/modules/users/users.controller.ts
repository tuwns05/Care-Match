import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '@app/common';
import { Role } from '@app/contracts';
import {
  ChangePasswordDto,
  ListUsersQueryDto,
  UpdateProfileDto,
  UpdateUserStatusDto,
} from './dto/users.dto';
import { UsersService } from './users.service';

@ApiTags('Users')
@ApiBearerAuth('bearer')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Xem thông tin tài khoản hiện tại' })
  getMe() {
    return this.usersService.getMe();
  }

  @Patch('me')
  @ApiOperation({ summary: 'Sửa thông tin chung (tên, điện thoại, ảnh)' })
  updateMe(@Body() dto: UpdateProfileDto) {
    return this.usersService.updateMe(dto);
  }

  @Patch('me/password')
  @ApiOperation({ summary: 'Đổi mật khẩu tài khoản hiện tại' })
  changePassword(@Body() dto: ChangePasswordDto) {
    return this.usersService.changePassword(dto);
  }

  @Roles(Role.ADMIN)
  @Get()
  @ApiOperation({ summary: 'Danh sách tài khoản, lọc theo vai trò và trạng thái (ADMIN)' })
  listUsers(@Query() query: ListUsersQueryDto) {
    return this.usersService.listUsers(query);
  }

  @Roles(Role.ADMIN)
  @Patch(':id/status')
  @ApiOperation({ summary: 'Khóa hoặc mở khóa tài khoản (ADMIN)' })
  updateUserStatus(@Param('id') id: string, @Body() dto: UpdateUserStatusDto) {
    return this.usersService.updateUserStatus(id, dto);
  }
}
