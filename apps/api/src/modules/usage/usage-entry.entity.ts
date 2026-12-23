import { Column, Entity, PrimaryColumn } from 'typeorm';

/** One line per answered request. Lines are only added, never changed. */
@Entity('usage_ledger')
export class UsageEntry {
  @PrimaryColumn({ type: 'uuid' })
  request_id: string;

  @Column({ type: 'uuid' })
  team_id: string;

  @Column({ type: 'uuid' })
  key_id: string;

  @Column({ type: 'text' })
  provider: string;

  @Column({ type: 'text' })
  model: string;

  @Column({ type: 'integer' })
  prompt_tokens: number;

  @Column({ type: 'integer' })
  completion_tokens: number;

  @Column({ type: 'integer' })
  total_tokens: number;

  @Column({ type: 'numeric' })
  cost_inr: number;

  /** The rate used, so an old cost can still be explained after the rate changes. */
  @Column({ type: 'numeric' })
  usd_inr: number;

  /** True when the provider sent no token count, for example because the client left early. */
  @Column({ type: 'boolean' })
  estimated: boolean;

  @Column({ type: 'timestamptz' })
  created_at: Date | string;
}
