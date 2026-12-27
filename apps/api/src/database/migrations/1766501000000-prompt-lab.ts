import type { MigrationInterface, QueryRunner } from 'typeorm';

export class PromptLab1766501000000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE TABLE prompts (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        team_id uuid NOT NULL REFERENCES teams ON DELETE CASCADE,
        name text NOT NULL, live_version integer,
        created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (team_id, name), UNIQUE (team_id, id)
      );
      CREATE TABLE prompt_versions (
        prompt_id uuid NOT NULL REFERENCES prompts ON DELETE CASCADE,
        version integer NOT NULL CHECK (version > 0),
        instructions text NOT NULL, template text NOT NULL, variables text[] NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (prompt_id,version)
      );
      ALTER TABLE prompts ADD CONSTRAINT live_prompt_fk FOREIGN KEY (id,live_version) REFERENCES prompt_versions(prompt_id,version);
      CREATE TABLE prompt_deployments (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        prompt_id uuid NOT NULL, version integer NOT NULL, actor_id uuid REFERENCES users ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        FOREIGN KEY (prompt_id,version) REFERENCES prompt_versions ON DELETE CASCADE
      );
      CREATE INDEX deployed_versions ON prompt_deployments (prompt_id, id DESC);
      CREATE TABLE datasets (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        team_id uuid NOT NULL REFERENCES teams ON DELETE CASCADE,
        name text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (team_id,name), UNIQUE (team_id,id)
      );
      CREATE TABLE dataset_items (
        dataset_id uuid NOT NULL REFERENCES datasets ON DELETE CASCADE,
        position integer NOT NULL, variables jsonb NOT NULL, expected text NOT NULL,
        PRIMARY KEY (dataset_id,position)
      );
      CREATE TABLE eval_runs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), team_id uuid NOT NULL,
        prompt_id uuid NOT NULL, dataset_id uuid NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(), cancelled_at timestamptz,
        FOREIGN KEY (team_id,prompt_id) REFERENCES prompts(team_id,id) ON DELETE CASCADE,
        FOREIGN KEY (team_id,dataset_id) REFERENCES datasets(team_id,id) ON DELETE CASCADE
      );
      CREATE INDEX eval_history ON eval_runs (team_id,created_at DESC);
      CREATE TABLE eval_results (
        request_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        run_id uuid NOT NULL REFERENCES eval_runs ON DELETE CASCADE,
        version integer NOT NULL, model text NOT NULL, position integer NOT NULL,
        state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','running','finished','failed','cancelled')),
        output text, correct boolean, latency_ms integer, cost_inr numeric(14,6),
        error_code text, started_at timestamptz, finished_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (run_id,position,version,model)
      );
      CREATE INDEX eval_pending ON eval_results(created_at,position) WHERE state = 'queued';
      CREATE INDEX eval_running ON eval_results(started_at) WHERE state = 'running';
      ALTER TABLE traces ADD COLUMN prompt_id uuid, ADD COLUMN prompt_version integer,
        ADD COLUMN source text NOT NULL DEFAULT 'api';
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE traces DROP COLUMN prompt_id, DROP COLUMN prompt_version, DROP COLUMN source;
      ALTER TABLE prompts DROP CONSTRAINT live_prompt_fk;
      DROP TABLE eval_results, eval_runs, dataset_items, datasets, prompt_deployments, prompt_versions, prompts;
    `);
  }
}
