import { Column, Entity } from 'typeorm';
import { BaseEntity } from '@app/database';
import { CertMatchedData, CertNameSource, CertVerificationStatus } from '@app/contracts';

@Entity({ name: 'certificate_verifications' })
export class CertificateVerificationEntity extends BaseEntity {
  @Column({ name: 'caregiver_id', type: 'uuid' })
  caregiverId: string;

  @Column({ name: 'cert_code', type: 'varchar', length: 60, nullable: true })
  certCode: string | null;

  @Column({ name: 'cert_number', type: 'varchar', length: 120 })
  certNumber: string;

  @Column({ name: 'normalized_cert_number', type: 'varchar', length: 120 })
  normalizedCertNumber: string;

  @Column({ name: 'issuing_authority', type: 'varchar', length: 150, nullable: true })
  issuingAuthority: string | null;

  @Column({ name: 'source_portal', type: 'varchar', length: 60, nullable: true })
  sourcePortal: string | null;

  @Column({
    name: 'status',
    type: 'varchar',
    length: 30,
    default: CertVerificationStatus.CHECKING,
  })
  status: CertVerificationStatus;

  @Column({ name: 'expected_name', type: 'varchar', length: 150, nullable: true })
  expectedName: string | null;

  @Column({ name: 'name_source', type: 'varchar', length: 20, nullable: true })
  nameSource: CertNameSource | null;

  @Column({ name: 'matched_data', type: 'jsonb', nullable: true })
  matchedData: CertMatchedData | null;

  @Column({ name: 'specialty_warning', type: 'boolean', default: false })
  specialtyWarning: boolean;

  @Column({ name: 'portal_url', type: 'text', nullable: true })
  portalUrl: string | null;

  @Column({ name: 'error_message', type: 'text', nullable: true })
  errorMessage: string | null;

  @Column({ name: 'checked_at', type: 'timestamptz', nullable: true })
  checkedAt: Date | null;
}
