import type { MigrationInterface, QueryRunner } from 'typeorm';

export class UsageLedger1766491200000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    // No foreign keys: the record of what was spent must outlive the team.
    await db.query(`
      CREATE TABLE usage_ledger (
        request_id        uuid PRIMARY KEY,
        team_id           uuid NOT NULL,
        key_id            uuid NOT NULL,
        provider          text NOT NULL,
        model             text NOT NULL,
        prompt_tokens     integer NOT NULL,
        completion_tokens integer NOT NULL,
        total_tokens      integer NOT NULL,
        cost_inr          numeric(14, 6) NOT NULL,
        usd_inr           numeric(10, 4) NOT NULL,
        estimated         boolean NOT NULL,
        created_at        timestamptz NOT NULL
      );
      CREATE INDEX usage_ledger_team_time ON usage_ledger (team_id, created_at);
      CREATE INDEX usage_ledger_time ON usage_ledger (created_at);
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query('DROP TABLE usage_ledger');
  }
}
