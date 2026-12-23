import type { MigrationInterface, QueryRunner } from 'typeorm';

export class RoutingPolicy1766484000000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER TABLE teams ADD COLUMN routing_policy text NOT NULL DEFAULT 'cheapest'
        CHECK (routing_policy IN ('cheapest', 'fastest', 'best_quality'))
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query('ALTER TABLE teams DROP COLUMN routing_policy');
  }
}
