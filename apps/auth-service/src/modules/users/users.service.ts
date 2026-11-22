import { Injectable, NotImplementedException } from '@nestjs/common';
import {
  ChangePasswordDto,
  ListUsersQueryDto,
  UpdateProfileDto,
  UpdateUserStatusDto,
} from './dto/users.dto';

@Injectable()
export class UsersService {
  async getMe() {
    throw new NotImplementedException();
  }

  async updateMe(_dto: UpdateProfileDto) {
    throw new NotImplementedException();
  }

  async changePassword(_dto: ChangePasswordDto) {
    throw new NotImplementedException();
  }

  async listUsers(_query: ListUsersQueryDto) {
    throw new NotImplementedException();
  }

  async updateUserStatus(_id: string, _dto: UpdateUserStatusDto) {
    throw new NotImplementedException();
  }
}
