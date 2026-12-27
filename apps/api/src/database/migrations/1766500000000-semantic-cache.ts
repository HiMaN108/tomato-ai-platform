import type { MigrationInterface, QueryRunner } from 'typeorm';

export class SemanticCache1766500000000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE EXTENSION IF NOT EXISTS vector;
      ALTER TABLE teams
        ADD COLUMN cache_enabled boolean NOT NULL DEFAULT true,
        ADD COLUMN cache_ttl_seconds integer NOT NULL DEFAULT 3600 CHECK (cache_ttl_seconds BETWEEN 1 AND 604800),
        ADD COLUMN cache_threshold float8 NOT NULL DEFAULT 0.92 CHECK (cache_threshold BETWEEN 0.8 AND 1),
        ADD COLUMN cache_epoch bigint NOT NULL DEFAULT 0;
      ALTER TABLE traces ADD COLUMN cache_status text NOT NULL DEFAULT 'bypass'
        CHECK (cache_status IN ('bypass','miss','hit'));
      CREATE TABLE cache_entries (
        team_id uuid NOT NULL REFERENCES teams ON DELETE CASCADE,
        scope_hash text NOT NULL,
        question_hash text NOT NULL,
        critical_hash text NOT NULL,
        embedding vector(384) NOT NULL,
        answer text NOT NULL,
        expires_at timestamptz NOT NULL,
        PRIMARY KEY (team_id, scope_hash, question_hash)
      );
      CREATE INDEX cache_candidates ON cache_entries (team_id, scope_hash, critical_hash, expires_at);
      CREATE INDEX cache_expiry ON cache_entries (expires_at);
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      DROP TABLE cache_entries;
      ALTER TABLE teams DROP COLUMN cache_enabled, DROP COLUMN cache_ttl_seconds, DROP COLUMN cache_threshold, DROP COLUMN cache_epoch;
      ALTER TABLE traces DROP COLUMN cache_status;
    `);
  }
}
