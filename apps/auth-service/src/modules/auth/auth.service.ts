import { Injectable, NotImplementedException } from '@nestjs/common';
import { LoginDto, RegisterDto } from './dto/auth.dto';

@Injectable()
export class AuthService {
  async register(_dto: RegisterDto) {
    throw new NotImplementedException();
  }

  async login(_dto: LoginDto) {
    throw new NotImplementedException();
  }

  async refresh() {
    throw new NotImplementedException();
  }

  async logout() {
    throw new NotImplementedException();
  }
}
