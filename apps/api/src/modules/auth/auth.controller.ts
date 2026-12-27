import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { ThrottlerGuard } from '@nestjs/throttler';
import { env } from '../../config/env.js';
import { CurrentUser, Public, type SessionUser } from './auth.decorators.js';
import { AuthService } from './auth.service.js';
import { LoginThrottlerGuard } from './login-throttler.guard.js';
import { LoginDto } from './login.dto.js';
import { SESSION_COOKIE } from './session.guard.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @UseGuards(ThrottlerGuard, LoginThrottlerGuard)
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) reply: FastifyReply) {
    const { token, expires, user } = await this.auth.login(dto.email, dto.password);
    reply.setCookie(SESSION_COOKIE, token, {
      path: '/',
      httpOnly: true, // page scripts cannot read it
      sameSite: 'lax', // other sites cannot send it with a POST
      secure: env.production,
      expires,
    });
    return user;
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const token = request.cookies[SESSION_COOKIE];
    if (token) await this.auth.logout(token);
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
  }

  @Get('me')
  me(@CurrentUser() user: SessionUser) {
    return user;
  }
}
