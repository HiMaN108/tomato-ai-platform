import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { assertName, parseTemplate, promptInput, render, type PromptVersion } from './template.js';
import type { ChatRequest } from '../gateway/chat.types.js';

@Injectable()
export class PromptsService {
  constructor(private readonly db: DataSource) {}

  list(teamId: string) {
    return this.db.query(
      `SELECT p.id,p.name,p.live_version,p.created_at,
        (SELECT jsonb_agg(to_jsonb(v) ORDER BY version DESC) FROM prompt_versions v WHERE v.prompt_id=p.id) AS versions,
        (SELECT jsonb_agg(to_jsonb(d) ORDER BY id DESC) FROM
          (SELECT id,version,created_at FROM prompt_deployments WHERE prompt_id=p.id ORDER BY id DESC LIMIT 10) d) AS history
       FROM prompts p WHERE p.team_id=$1 ORDER BY p.created_at DESC`, [teamId],
    );
  }

  async save(teamId: string, name: string, instructions: string, template: string, baseVersion: number) {
    assertName(name);
    const parsed = parseTemplate(instructions, template);
    return this.db.transaction(async (tx) => {
      await tx.query('INSERT INTO prompts (team_id,name) VALUES ($1,$2) ON CONFLICT DO NOTHING', [teamId, name]);
      const [{ id }] = await tx.query<{ id: string }[]>('SELECT id FROM prompts WHERE team_id=$1 AND name=$2 FOR UPDATE', [teamId, name]);
      const [{ current }] = await tx.query<{ current: number }[]>('SELECT coalesce(max(version),0) AS current FROM prompt_versions WHERE prompt_id=$1', [id]);
      if (current !== baseVersion) throw new ConflictException('This prompt already has a newer version. Reload it before saving.');
      const [created] = await tx.query<PromptVersion[]>(
        'INSERT INTO prompt_versions (prompt_id,version,instructions,template,variables) VALUES ($1,$2,$3,$4,$5) RETURNING *',
        [id, current + 1, instructions, template, parsed.variables],
      );
      return created;
    });
  }

  async promote(teamId: string, promptId: string, version: number, actor: string) {
    await this.db.transaction(async (tx) => {
      const [known] = await tx.query<{live_version: number | null}[]>(
        `SELECT live_version FROM prompts p JOIN prompt_versions v ON v.prompt_id=p.id
         WHERE team_id=$1 AND p.id=$2 AND v.version=$3 FOR UPDATE OF p`, [teamId, promptId, version],
      );
      if (!known) throw new NotFoundException('No such prompt version');
      if (known.live_version === version) return;
      await tx.query('UPDATE prompts SET live_version=$2 WHERE id=$1', [promptId, version]);
      await tx.query('INSERT INTO prompt_deployments (prompt_id,version,actor_id) VALUES ($1,$2,$3)', [promptId, version, actor]);
    });
  }

  async resolve(teamId: string, input: ChatRequest) {
    const { name, version, variables } = promptInput(input.prompt);
    if (input.messages.length) throw new BadRequestException('Send either a registry prompt or messages');
    const [found] = await this.db.query<PromptVersion[]>(
      `SELECT v.* FROM prompts p JOIN prompt_versions v ON v.prompt_id=p.id AND v.version=coalesce($3::int,p.live_version)
       WHERE p.team_id=$1 AND p.name=$2`, [teamId, name, version ?? null],
    );
    if (!found) throw new NotFoundException('Prompt version unavailable. Check its name or promote a version first.');
    // Remove raw variables. Cache and traces only use the immutable version identity.
    return { ...input, messages: render(found, variables), prompt: { id: found.prompt_id, version: found.version } };
  }
}
