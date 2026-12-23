import { Controller, Get } from '@nestjs/common';
import { Roles } from '../auth/auth.decorators.js';
import { Router } from './routing/router.js';

@Roles('admin')
@Controller('admin/providers')
export class ProviderHealthController {
  constructor(private readonly router: Router) {}

  @Get()
  list() {
    return this.router.health();
  }
}
