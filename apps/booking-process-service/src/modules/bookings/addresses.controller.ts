import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Header,
  NotFoundException,
} from '@nestjs/common';
import { CurrentUser, Roles } from '@app/common';
import { Role } from '@app/contracts';
import { DataSource, EntityManager } from 'typeorm';
import { IsBoolean, IsLatitude, IsLongitude, IsNumber, Matches, MaxLength } from 'class-validator';
class Address {
  @Matches(/\S/) @MaxLength(60) label: string;
  @Matches(/\S/) @MaxLength(500) address: string;
  @IsNumber() @IsLatitude() lat: number;
  @IsNumber() @IsLongitude() lon: number;
  @IsBoolean() makeDefault: boolean;
}
@Controller('bookings/addresses')
@Roles(Role.CUSTOMER)
export class AddressesController {
  constructor(private db: DataSource) {}
  @Get()
  @Header('Cache-Control', 'private, no-store')
  async list(@CurrentUser('sub') user: string) {
    const saved = await this.db.query(
      'SELECT id,label,address,lat,lon,is_default AS "isDefault" FROM customer_addresses WHERE customer_id=$1 ORDER BY is_default DESC,updated_at DESC',
      [user],
    );
    const recent = await this.db.query(
      `SELECT service_address AS address,service_lat AS lat,service_lon AS lon
 FROM bookings WHERE customer_id=$1 AND service_lat IS NOT NULL AND service_lon IS NOT NULL AND (series_id IS NULL OR id=series_id)
 GROUP BY service_address,service_lat,service_lon ORDER BY max(created_at) DESC LIMIT 5`,
      [user],
    );
    return { saved, recent };
  }
  private change(user: string, action: (m: EntityManager) => Promise<void>) {
    return this.db.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 612))', [user]);
      await action(m);
      await m.query(
        `UPDATE customer_addresses SET is_default=true WHERE id=(SELECT id FROM customer_addresses WHERE customer_id=$1 ORDER BY updated_at DESC,id LIMIT 1) AND NOT EXISTS(SELECT 1 FROM customer_addresses WHERE customer_id=$1 AND is_default)`,
        [user],
      );
      return { success: true };
    });
  }
  @Post()
  save(@CurrentUser('sub') user: string, @Body() dto: Address) {
    return this.change(user, async (m) => {
      if (dto.makeDefault)
        await m.query(
          'UPDATE customer_addresses SET is_default=false WHERE customer_id=$1 AND is_default',
          [user],
        );
      await m.query(
        `INSERT INTO customer_addresses(customer_id,label,address,lat,lon,is_default) VALUES($1,$2,$3,$4,$5,$6)
 ON CONFLICT(customer_id,address,lat,lon) DO UPDATE SET label=excluded.label,is_default=customer_addresses.is_default OR excluded.is_default,updated_at=now()`,
        [user, dto.label.trim(), dto.address.trim(), dto.lat, dto.lon, dto.makeDefault],
      );
    });
  }
  @Delete(':id')
  remove(@CurrentUser('sub') user: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.change(user, async (m) => {
      const [deleted] = await m.query(
        'DELETE FROM customer_addresses WHERE customer_id=$1 AND id=$2 RETURNING id',
        [user, id],
      );
      if (!deleted.length) throw new NotFoundException('Không tìm thấy địa chỉ');
    });
  }
}
