import { Body, Controller, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '@app/common';
import { AuthService } from './auth.service';
import { LoginDto, RegisterDto } from './dto/auth.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  @ApiOperation({ summary: 'Đăng ký tài khoản khách hoặc nhân viên' })
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Public()
  @Post('login')
  @ApiOperation({ summary: 'Đăng nhập, trả access token; refresh token đặt trong cookie HttpOnly' })
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Public()
  @Post('refresh')
  @ApiOperation({ summary: 'Cấp access token mới từ cookie refresh token' })
  refresh() {
    return this.authService.refresh();
  }

  @ApiBearerAuth('bearer')
  @Post('logout')
  @ApiOperation({ summary: 'Đăng xuất và xóa refresh token' })
  logout() {
    return this.authService.logout();
  }
}
