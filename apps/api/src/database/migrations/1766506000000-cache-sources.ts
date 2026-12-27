import type { MigrationInterface, QueryRunner } from 'typeorm';

/** A reused answer must name the model that wrote it, and say so if it was cut at max_tokens. */
export class CacheSources1766506000000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE cache_entries
        ADD COLUMN model text,
        ADD COLUMN finish_reason text NOT NULL DEFAULT 'stop' CHECK (finish_reason IN ('stop', 'length'))
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query('ALTER TABLE cache_entries DROP COLUMN model, DROP COLUMN finish_reason');
  }
}
