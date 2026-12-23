import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Teams made by the eval hook, so the dashboard can keep them apart from real ones. */
export class TestTeams1766487600000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query('ALTER TABLE teams ADD COLUMN is_test boolean NOT NULL DEFAULT false');
    // Until now only the eval hook made teams without a login.
    await db.query('UPDATE teams SET is_test = true WHERE NOT EXISTS (SELECT 1 FROM users WHERE users.team_id = teams.id)');
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query('ALTER TABLE teams DROP COLUMN is_test');
  }
}
