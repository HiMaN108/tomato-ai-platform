import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Traces1766494800000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE TABLE traces (
        request_id        uuid PRIMARY KEY,
        team_id           uuid NOT NULL,
        key_id            uuid NOT NULL,
        created_at        timestamptz NOT NULL,
        outcome           text NOT NULL CHECK (outcome IN ('ok', 'failed', 'limited', 'rejected', 'client_left')),
        status            integer NOT NULL,
        error_code        text,
        stream            boolean NOT NULL,
        route             text,
        provider          text,
        model             text,
        fallback          boolean NOT NULL,
        cache_hit         boolean NOT NULL,
        prompt_tokens     integer NOT NULL,
        completion_tokens integer NOT NULL,
        total_tokens      integer NOT NULL,
        cost_inr          numeric(14, 6) NOT NULL,
        latency_ms        integer NOT NULL,
        first_token_ms    integer,
        overhead_ms       real,
        attempts          jsonb NOT NULL
      );
      CREATE INDEX traces_team_time ON traces (team_id, created_at DESC);
      CREATE INDEX traces_time ON traces (created_at DESC);
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query('DROP TABLE traces');
  }
}
