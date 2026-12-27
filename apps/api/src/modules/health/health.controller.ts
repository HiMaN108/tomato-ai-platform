import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { env, services } from '../../config/env.js';
import { EmbeddingService } from '../cache/embedding.service.js';
import { Router } from '../gateway/routing/router.js';
import { Public } from '../auth/auth.decorators.js';

@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly db: DataSource, private readonly embeddings: EmbeddingService, private readonly router: Router) {}

  @Get()
  async check() {
    if (env.production && (services.gateway || services.control) && (!this.embeddings.ready() || this.router.providers.length < 2)) {
      throw new ServiceUnavailableException('Check provider and embedding configuration');
    }
    await this.db.query('SELECT 1');
    return { status: 'ok', ...(process.env.NODE_ENV === 'test' && process.env.OFFLINE_QA === 'true' && { simulated: true }) };
  }
}
