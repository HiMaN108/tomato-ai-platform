import type { MigrationInterface, QueryRunner } from 'typeorm';

export class TrafficExperiments1766504000000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE TABLE traffic_experiments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        team_id uuid NOT NULL REFERENCES teams ON DELETE CASCADE,
        actor_id uuid REFERENCES users ON DELETE SET NULL,
        mode text NOT NULL CHECK (mode IN ('split', 'shadow')),
        candidate text NOT NULL,
        sample_percent smallint NOT NULL CHECK (sample_percent BETWEEN 1 AND 100),
        started_at timestamptz NOT NULL DEFAULT now(),
        expires_at timestamptz NOT NULL,
        ended_at timestamptz,
        CHECK (expires_at > started_at AND (mode = 'shadow' OR sample_percent < 100))
      );
      CREATE UNIQUE INDEX experiment_active ON traffic_experiments(team_id) WHERE ended_at IS NULL;
      CREATE INDEX experiment_history ON traffic_experiments(team_id, started_at DESC);
      ALTER TABLE traces ADD COLUMN experiment_id uuid, ADD COLUMN variant text,
        ADD COLUMN parent_request_id uuid, ADD COLUMN output_agrees boolean;
      CREATE INDEX experiment_traces ON traces (team_id,experiment_id,created_at DESC) WHERE experiment_id IS NOT NULL;
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE traces DROP COLUMN experiment_id, DROP COLUMN variant,
        DROP COLUMN parent_request_id, DROP COLUMN output_agrees;
      DROP TABLE traffic_experiments;
    `);
  }
}
