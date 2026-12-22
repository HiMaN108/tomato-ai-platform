import type { MigrationInterface, QueryRunner } from 'typeorm';

export class BlockedTopics1766448000000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`ALTER TABLE teams ADD COLUMN blocked_topics text[] NOT NULL DEFAULT '{}'`);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query('ALTER TABLE teams DROP COLUMN blocked_topics');
  }
}
