import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Exact words, numbers and negations are now checked apart from similarity, so the score only has to
 * confirm the match. 0.85 keeps true paraphrases that 0.92 refused. Thresholds a team chose are kept.
 */
export class CacheThreshold1766505000000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query('ALTER TABLE teams ALTER COLUMN cache_threshold SET DEFAULT 0.85');
    await db.query('UPDATE teams SET cache_threshold = 0.85 WHERE cache_threshold = 0.92');
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query('ALTER TABLE teams ALTER COLUMN cache_threshold SET DEFAULT 0.92');
  }
}
