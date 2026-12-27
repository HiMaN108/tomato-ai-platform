import { Injectable } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerRequest } from '@nestjs/throttler';

/** A per-account bucket in addition to the per-IP throttle on the login endpoint. */
@Injectable()
export class LoginThrottlerGuard extends ThrottlerGuard {
  protected override handleRequest(props: ThrottlerRequest): Promise<boolean> {
    return super.handleRequest({ ...props, limit: 10 });
  }

  protected override async getTracker(request: { body?: { email?: unknown } }): Promise<string> {
    const email = request.body?.email;
    return 'account:' + (typeof email === 'string' ? email.trim().toLowerCase() : '');
  }
}
