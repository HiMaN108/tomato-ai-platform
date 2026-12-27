import type { MigrationInterface, QueryRunner } from 'typeorm';

export class EvalCooldown1766503000000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query('ALTER TABLE eval_runs ADD COLUMN resume_at timestamptz');
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query('ALTER TABLE eval_runs DROP COLUMN resume_at');
  }
}
