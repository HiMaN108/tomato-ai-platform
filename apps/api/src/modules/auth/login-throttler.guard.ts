import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * Counts attempts per account. Counting by IP address would put everyone in one bucket,
 * because requests arrive through the web server.
 */
@Injectable()
export class LoginThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(request: { body?: { email?: unknown } }): Promise<string> {
    const email = request.body?.email;
    return typeof email === 'string' ? email.trim().toLowerCase() : '';
  }
}
