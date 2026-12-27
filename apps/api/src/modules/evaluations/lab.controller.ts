import { randomUUID } from 'node:crypto';
import { BadRequestException, Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiKeysService } from '../api-keys/api-keys.service.js';
import { CurrentUser, Roles, WorkspaceTeam, type SessionUser } from '../auth/auth.decorators.js';
import { EmbeddingService } from '../cache/embedding.service.js';
import { GatewayService } from '../gateway/gateway.service.js';
import { toOpenAiError } from '../gateway/openai-error.js';
import { parseChaos } from '../gateway/routing/chaos.js';
import { Router } from '../gateway/routing/router.js';
import { PromptsService } from '../prompts/prompts.service.js';
import { EvaluationsService } from './evaluations.service.js';
import { PlaygroundDto, PromoteDto, SaveDatasetDto, SavePromptDto, StartRunDto } from './lab.dto.js';

@Roles('admin', 'member')
@Controller('workspace/:teamId')
export class LabController {
  constructor(
    private readonly prompts: PromptsService, private readonly evaluations: EvaluationsService,
    private readonly router: Router, private readonly keys: ApiKeysService,
    private readonly gateway: GatewayService, private readonly embeddings: EmbeddingService,
  ) {}

  @Get('models')
  async models(@WorkspaceTeam() teamId: string) {
    const caller = await this.keys.workspaceCaller(teamId);
    return {
      providers: this.router.providers, models: this.router.targets.map((t) => t.model),
      primary: this.router.resolve('auto', caller.policy, 'completion').candidates[0].model,
      experiment: caller.experiment ?? null,
      provider_by_model: Object.fromEntries(this.router.targets.map((t) => [t.model, t.provider.name])),
      cache_available: this.embeddings.ready() && caller.cacheEnabled,
    };
  }

  @Get('prompts')
  list(@WorkspaceTeam() teamId: string) {
    return this.prompts.list(teamId);
  }

  @Post('prompts')
  save(@WorkspaceTeam() teamId: string, @Body() dto: SavePromptDto) {
    return this.prompts.save(teamId, dto.name, dto.instructions, dto.template, dto.base_version);
  }

  @Post('prompts/:id/promote')
  @HttpCode(204)
  promote(@WorkspaceTeam() teamId: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PromoteDto, @CurrentUser() user: SessionUser) {
    return this.prompts.promote(teamId, id, dto.version, user.id);
  }

  @Get('datasets')
  datasets(@WorkspaceTeam() teamId: string) {
    return this.evaluations.datasets(teamId);
  }

  @Get('datasets/:id')
  items(@WorkspaceTeam() teamId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.evaluations.items(teamId, id);
  }

  @Post('datasets')
  addDataset(@WorkspaceTeam() teamId: string, @Body() dto: SaveDatasetDto) {
    return this.evaluations.saveDataset(teamId, dto);
  }

  @Get('runs')
  history(@WorkspaceTeam() teamId: string) {
    return this.evaluations.runs(teamId);
  }

  @Post('runs')
  @HttpCode(202)
  start(@WorkspaceTeam() teamId: string, @Body() dto: StartRunDto) {
    return this.evaluations.start(teamId, dto);
  }

  @Get('runs/:id')
  report(@WorkspaceTeam() teamId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.evaluations.report(teamId, id);
  }

  @Post('runs/:id/cancel')
  @HttpCode(204)
  cancel(@WorkspaceTeam() teamId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.evaluations.cancel(teamId, id);
  }

  @Post('playground')
  @HttpCode(200)
  async preview(@WorkspaceTeam() teamId: string, @Body() dto: PlaygroundDto) {
    if (!dto.model || Boolean(dto.prompt) === Boolean(dto.message?.trim())) throw new BadRequestException('Provide a model and either a message or a prompt');
    const caller = await this.keys.workspaceCaller(teamId);
    const chaos = parseChaos(dto.fail_provider ? `fail-provider=${dto.fail_provider}` : undefined, this.router.providers);
    const requestId = randomUUID();
    const startedAt = performance.now();
    try {
      const result = await this.gateway.complete({
        model: dto.model, messages: dto.prompt ? [] : [{ role: 'user', content: dto.message }],
        ...(dto.prompt && { prompt: dto.prompt }), temperature: 0, max_tokens: 512, cache: dto.cache ?? true,
      }, { requestId, startedAt, caller, chaos, client: AbortSignal.timeout(90_000), source: 'playground' });
      return {
        request_id: requestId, content: result.value.choices[0].message.content,
        model: result.target.model, provider: result.cache === 'hit' ? 'cache' : result.target.provider.name,
        cache: result.cache, fallback: result.fallback, usage: result.value.usage,
        cost_inr: result.costInr, latency_ms: Math.round(performance.now() - startedAt),
      };
    } catch (error) {
      const { code, message } = toOpenAiError(error);
      return { request_id: requestId, error: { code, message } };
    }
  }
}
