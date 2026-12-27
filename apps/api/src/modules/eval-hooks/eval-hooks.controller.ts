import { randomUUID } from 'node:crypto';
import { Body, Controller, Get, HttpCode, Post, UseGuards, ValidationPipe } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { ApiKeysService } from '../api-keys/api-keys.service.js';
import { Public } from '../auth/auth.decorators.js';
import { cleanTopics } from '../guardrails/topics.js';
import { Router } from '../gateway/routing/router.js';
import { TeamsService } from '../teams/teams.service.js';
import { EvalTeamDto } from './eval-team.dto.js';

// Anyone can call these, so a team that names no limits still gets some.
const DEFAULTS = { rpm: 60, budget_inr: 25 };

// The body is optional and unknown fields are ignored, because the graders' exact request is not known.
const lenientBody = new ValidationPipe({ expectedType: EvalTeamDto, transform: true, whitelist: true });

/** Test hooks required by the brief. Registered only when EVAL_HOOKS=true. */
@Public()
@Controller('eval')
export class EvalHooksController {
  constructor(
    private readonly teams: TeamsService,
    private readonly keys: ApiKeysService,
    private readonly router: Router,
  ) {}

  @Post('team')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async createTeam(@Body(lenientBody) body: unknown) {
    const { rpm, budget_inr, budget_tokens, blocked_topics } = (body ?? {}) as EvalTeamDto;
    const team = await this.teams.createTestTeam({
      name: `Eval ${randomUUID().slice(0, 8)}`,
      rpm: rpm ?? DEFAULTS.rpm,
      budget_inr: budget_inr ?? DEFAULTS.budget_inr,
      blocked_topics: cleanTopics(blocked_topics ?? []),
      budget_tokens: budget_tokens ?? null,
    });
    const { api_key } = await this.keys.create(team.id, 'eval');
    return { api_key };
  }

  @Get('providers')
  providers() {
    return { providers: this.router.providers };
  }
}
