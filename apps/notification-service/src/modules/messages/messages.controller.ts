import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '@app/common';
import { Role } from '@app/contracts';
import { CreateMessageDto, ListMessagesQueryDto } from './dto/messages.dto';
import { MessagesService } from './messages.service';

@ApiTags('Messages')
@ApiBearerAuth('bearer')
@Roles(Role.CUSTOMER, Role.CAREGIVER)
@Controller('messages')
export class MessagesController {
  constructor(private readonly messagesService: MessagesService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách tin nhắn trao đổi theo đơn đặt lịch' })
  listMessages(@Query() query: ListMessagesQueryDto) {
    return this.messagesService.listMessages(query);
  }

  @Post()
  @ApiOperation({ summary: 'Gửi tin nhắn trao đổi trong đơn đặt lịch' })
  sendMessage(@Body() dto: CreateMessageDto) {
    return this.messagesService.sendMessage(dto);
  }
}
