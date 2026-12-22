import cookie from '@fastify/cookie';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import { env } from './config/env.js';

const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter());
await app.register(cookie);

// Like Fastify's own JSON parser, but an empty body is allowed: POST /api/eval/team may have none.
app.useBodyParser('application/json', { bodyLimit: 4 * 1024 * 1024 }, (_request, body, done) => {
  const text = body.toString();
  if (!text) return done(null, undefined);
  try {
    done(null, JSON.parse(text));
  } catch {
    done(new BadRequestException('The request body is not valid JSON'));
  }
});

app.setGlobalPrefix('api', { exclude: ['v1/chat/completions', 'v1/models'] });
app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
app.enableShutdownHooks();
await app.listen(env.port, '0.0.0.0');
