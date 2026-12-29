import { MigrationInterface, QueryRunner } from 'typeorm';
export class WorkSessions1700000055000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`CREATE TABLE work_sessions(
 caregiver_id uuid PRIMARY KEY,session_id uuid,verified_at timestamptz,last_seen timestamptz,
 lat double precision,lon double precision,paused_at timestamptz,missed int NOT NULL DEFAULT 0,
 auto boolean NOT NULL DEFAULT false,challenge uuid,issued_at timestamptz,first_turn text,
 failures int NOT NULL DEFAULT 0,locked_until timestamptz,reviewed_by uuid,reviewed_at timestamptz);
 CREATE TABLE work_frame_checks(caregiver_id uuid NOT NULL,digest text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(caregiver_id,digest));
 CREATE INDEX work_frame_expiry ON work_frame_checks(created_at);`);
  }
  async down(q: QueryRunner) {
    await q.query('DROP TABLE work_frame_checks,work_sessions');
  }
}
