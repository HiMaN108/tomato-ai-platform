import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Refunds1766502000000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE SCHEMA refund_demo;
      CREATE TABLE refund_demo.orders (
        order_id text PRIMARY KEY, item text NOT NULL,
        amount_paise integer NOT NULL CHECK (amount_paise > 0),
        status text NOT NULL CHECK (status IN ('delivered','in_transit','cancelled')),
        age_hours integer NOT NULL CHECK (age_hours >= 0)
      );
      INSERT INTO refund_demo.orders VALUES
        ('TMT-1042','Paneer platter',149900,'delivered',2),
        ('TMT-1043','Masala dosa',24900,'delivered',54),
        ('TMT-1044','Veg biryani',38900,'in_transit',0),
        ('TMT-1045','Mango lassi',15900,'delivered',1);
      CREATE TABLE refund_demo.refunds (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        team_id uuid NOT NULL REFERENCES teams ON DELETE CASCADE,
        order_id text NOT NULL REFERENCES refund_demo.orders,
        amount_paise integer NOT NULL CHECK (amount_paise > 0),
        reason text NOT NULL,
        request_id uuid NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (team_id,order_id)
      );
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query('DROP TABLE refund_demo.refunds, refund_demo.orders; DROP SCHEMA refund_demo');
  }
}
