import { Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, MoreThan, Repository } from 'typeorm';
import { hashPassword, randomToken, sha256, verifyPassword } from '../../common/crypto.js';
import { env } from '../../config/env.js';
import { User } from '../users/user.entity.js';
import type { SessionUser } from './auth.decorators.js';
import { Session } from './session.entity.js';

const publicUser = ({ id, email, role, team_id }: User): SessionUser => ({ id, email, role, team_id });

@Injectable()
export class AuthService {
  // Checked when the email is unknown, so response time does not reveal which emails exist.
  private readonly decoyHash = hashPassword(randomToken());

  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Session) private readonly sessions: Repository<Session>,
  ) {}

  async login(email: string, password: string) {
    const user = await this.users.findOneBy({ email });
    const valid = await verifyPassword(password, user?.password_hash ?? (await this.decoyHash));
    if (!user || !valid) throw new UnauthorizedException('Wrong email or password');

    const token = randomToken();
    const expires = new Date(Date.now() + env.sessionHours * 3_600_000);
    await this.sessions.delete({ user_id: user.id, expires_at: LessThan(new Date()) });
    await this.sessions.insert({ token_hash: sha256(token), user_id: user.id, expires_at: expires });
    return { token, expires, user: publicUser(user) };
  }

  async userForToken(token: string): Promise<SessionUser | null> {
    const session = await this.sessions.findOneBy({ token_hash: sha256(token), expires_at: MoreThan(new Date()) });
    const user = session && (await this.users.findOneBy({ id: session.user_id }));
    return user ? publicUser(user) : null;
  }

  async logout(token: string): Promise<void> {
    await this.sessions.delete({ token_hash: sha256(token) });
  }
}
