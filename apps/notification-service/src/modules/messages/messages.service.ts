import { Injectable, NotImplementedException } from '@nestjs/common';
import { CreateMessageDto, ListMessagesQueryDto } from './dto/messages.dto';

@Injectable()
export class MessagesService {
  async listMessages(_query: ListMessagesQueryDto) {
    throw new NotImplementedException();
  }

  async sendMessage(_dto: CreateMessageDto) {
    throw new NotImplementedException();
  }
}
