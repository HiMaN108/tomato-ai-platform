import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

export type UserRole = 'admin' | 'member';

/** Admins run the platform and have no team. Members belong to exactly one team. */
@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'text' })
  email: string;

  @Column({ type: 'text' })
  password_hash: string;

  @Column({ type: 'text' })
  role: UserRole;

  @Column({ type: 'uuid', nullable: true })
  team_id: string | null;
}
