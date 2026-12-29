import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsUUID,
  IsArray,
  IsDateString,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { EkycStatus } from '@app/contracts';

export class OcrCccdDto {
  @ApiProperty({ description: 'Ảnh CCCD mặt trước dạng base64 data URL' })
  @IsString()
  @IsNotEmpty({ message: 'Thiếu ảnh CCCD mặt trước' })
  frontImage: string;

  @ApiProperty({ description: 'Ảnh CCCD mặt sau dạng base64 data URL' })
  @IsString()
  @IsNotEmpty({ message: 'Thiếu ảnh CCCD mặt sau' })
  backImage: string;
}

export class SubmitEkycDto {
  @ApiProperty({ example: '079095001234', description: 'Số CCCD 12 chữ số' })
  @IsString()
  @Matches(/^\d{12}$/, { message: 'Số CCCD phải gồm đúng 12 chữ số' })
  idNumber: string;

  @ApiProperty({ example: 'Nguyễn Văn A' })
  @IsString()
  @IsNotEmpty({ message: 'Họ và tên không được để trống' })
  @MinLength(2, { message: 'Họ và tên phải có ít nhất 2 ký tự' })
  @MaxLength(150, { message: 'Họ và tên tối đa 150 ký tự' })
  fullName: string;

  @ApiProperty({ example: '1995-05-12', description: 'Ngày sinh định dạng YYYY-MM-DD' })
  @IsDateString({}, { message: 'Ngày sinh phải đúng định dạng YYYY-MM-DD' })
  dateOfBirth: string;

  @ApiProperty({ example: '123 Lê Lợi, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh' })
  @IsString()
  @IsNotEmpty({ message: 'Địa chỉ thường trú không được để trống' })
  @MinLength(3, { message: 'Địa chỉ phải có ít nhất 3 ký tự' })
  @MaxLength(300, { message: 'Địa chỉ tối đa 300 ký tự' })
  address: string;

  @ApiProperty({ example: '2021-05-10', description: 'Ngày cấp CCCD định dạng YYYY-MM-DD' })
  @IsDateString({}, { message: 'Ngày cấp phải đúng định dạng YYYY-MM-DD' })
  issueDate: string;

  @ApiProperty({ example: 'Cục trưởng Cục Cảnh sát QLHC về TTXH' })
  @IsString()
  @IsNotEmpty({ message: 'Nơi cấp không được để trống' })
  @MinLength(3, { message: 'Nơi cấp phải có ít nhất 3 ký tự' })
  @MaxLength(200, { message: 'Nơi cấp tối đa 200 ký tự' })
  issuePlace: string;

  @ApiProperty({ description: 'Ảnh CCCD mặt trước dạng base64 data URL' })
  @IsString()
  @IsNotEmpty({ message: 'Thiếu ảnh CCCD mặt trước' })
  frontImage: string;

  @ApiProperty({ description: 'Ảnh CCCD mặt sau dạng base64 data URL' })
  @IsString()
  @IsNotEmpty({ message: 'Thiếu ảnh CCCD mặt sau' })
  backImage: string;

  @ApiProperty({ description: 'Ảnh chân dung (selfie) dạng base64 data URL' })
  @IsString()
  @IsNotEmpty({ message: 'Thiếu ảnh chân dung (selfie)' })
  selfieImage: string;

  @IsUUID() livenessProof: string;
}

export class EnrollmentScan {
  @IsUUID() challenge: string;
  @IsArray()
  @ArrayMinSize(3)
  @ArrayMaxSize(3)
  @IsString({ each: true })
  @MaxLength(220000, { each: true })
  @Matches(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/, { each: true })
  frames: string[];
}

export class AdminListEkycQueryDto {
  @ApiPropertyOptional({ enum: EkycStatus })
  @IsOptional()
  @IsEnum(EkycStatus)
  status?: EkycStatus;
}

export class AdminEkycDecisionDto {
  @ApiProperty({ enum: [EkycStatus.VERIFIED, EkycStatus.REJECTED] })
  @IsIn([EkycStatus.VERIFIED, EkycStatus.REJECTED], {
    message: 'Trạng thái duyệt chỉ chấp nhận VERIFIED hoặc REJECTED',
  })
  status: EkycStatus.VERIFIED | EkycStatus.REJECTED;

  @ApiPropertyOptional({ example: 'Đã đối chiếu thủ công CCCD hợp lệ' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}
