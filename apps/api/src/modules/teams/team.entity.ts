import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { Policy } from '../gateway/routing/policy.js';

// pg returns numeric and bigint as strings to avoid losing precision. These limits are far below 2^53.
const asNumber = {
  to: (value: number | null) => value,
  from: (value: string | null) => (value === null ? null : Number(value)),
};

@Entity('teams')
export class Team {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'text' })
  name: string;

  /** Requests per minute for each key. */
  @Column({ type: 'integer' })
  rpm: number;

  /** Null means no limit. */
  @Column({ type: 'numeric', nullable: true, transformer: asNumber })
  budget_inr: number | null;

  /** Null means no limit. */
  @Column({ type: 'bigint', nullable: true, transformer: asNumber })
  budget_tokens: number | null;

  @Column({ type: 'text', array: true, default: () => "'{}'" })
  blocked_topics: string[];

  @Column({ type: 'text', default: 'cheapest' })
  routing_policy: Policy;

  /** Made by the eval hook. */
  @Column({ type: 'boolean', default: false })
  is_test: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;
}
