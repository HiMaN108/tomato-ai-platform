import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { randomToken, sha256 } from '../../common/crypto.js';
import { ApiKey } from './api-key.entity.js';

@Injectable()
export class ApiKeysService {
  constructor(@InjectRepository(ApiKey) private readonly keys: Repository<ApiKey>) {}

  list(teamId: string): Promise<ApiKey[]> {
    return this.keys.find({ where: { team_id: teamId }, order: { created_at: 'DESC' } });
  }

  findActive(key: string): Promise<ApiKey | null> {
    return this.keys.findOneBy({ key_hash: sha256(key), revoked_at: IsNull() });
  }

  /** The full key is returned here and never again: only its hash is stored. */
  async create(teamId: string, name: string) {
    const key = `tmt_${randomToken()}`;
    const { id, prefix } = await this.keys.save({
      team_id: teamId,
      name,
      prefix: key.slice(0, 12),
      key_hash: sha256(key),
    });
    return { id, name, prefix, api_key: key };
  }

  async revoke(teamId: string, id: string): Promise<void> {
    // Another team's key gives the same 404 as a missing one, so IDs cannot be probed.
    const { affected } = await this.keys.update({ id, team_id: teamId, revoked_at: IsNull() }, { revoked_at: new Date() });
    if (!affected) throw new NotFoundException('No active key with that ID');
  }
}
