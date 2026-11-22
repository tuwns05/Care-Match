import { Entity } from 'typeorm';
import { BaseEntity } from '@app/database';

@Entity({ name: 'users' })
export class UserEntity extends BaseEntity {}
