import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Initial1766361600000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE TABLE teams (
        id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name          text NOT NULL,
        rpm           integer NOT NULL CHECK (rpm > 0),
        budget_inr    numeric(14, 6) CHECK (budget_inr >= 0),
        budget_tokens bigint CHECK (budget_tokens >= 0),
        created_at    timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE users (
        id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email         text NOT NULL UNIQUE CHECK (email = lower(email)),
        password_hash text NOT NULL,
        role          text NOT NULL,
        team_id       uuid REFERENCES teams (id) ON DELETE CASCADE,
        CHECK ((role = 'admin' AND team_id IS NULL) OR (role = 'member' AND team_id IS NOT NULL))
      );
      CREATE INDEX users_team_id ON users (team_id);

      CREATE TABLE sessions (
        token_hash text PRIMARY KEY,
        user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        expires_at timestamptz NOT NULL
      );
      CREATE INDEX sessions_user_id ON sessions (user_id);

      CREATE TABLE api_keys (
        id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        team_id    uuid NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
        name       text NOT NULL,
        prefix     text NOT NULL,
        key_hash   text NOT NULL UNIQUE,
        created_at timestamptz NOT NULL DEFAULT now(),
        revoked_at timestamptz
      );
      CREATE INDEX api_keys_team_id ON api_keys (team_id);
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query('DROP TABLE api_keys, sessions, users, teams');
  }
}
