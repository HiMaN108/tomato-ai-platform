import cookie from '@fastify/cookie';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import { DataSource } from 'typeorm';
import { parseBody } from './common/json.js';
import { env } from './config/env.js';

const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter({
  trustProxy: env.proxyHops ? (_address, hop) => hop < env.proxyHops : false,
  requestTimeout: 30_000,
  bodyLimit: 4 * 1024 * 1024,
}));
await app.register(cookie);

// Like Fastify's own JSON parser, but an empty body is allowed: POST /api/eval/team may have none.
app.useBodyParser('application/json', { bodyLimit: 4 * 1024 * 1024 }, (_request, body, done) => {
  let parsed: unknown;
  try {
    parsed = parseBody(body);
  } catch {
    return done(new BadRequestException('Invalid JSON body or unsupported nesting'));
  }
  done(null, parsed);
});

app.getHttpAdapter().getInstance().addHook('onRequest', async (request, reply) => {
  reply.header('cache-control', 'no-store').header('x-content-type-options', 'nosniff');
  const origin = request.headers.origin;
  if (request.method !== 'GET' && request.method !== 'HEAD' && request.url.startsWith('/api/') &&
      ((origin && !env.origins.includes(origin)) || (!origin && request.headers['sec-fetch-site'] === 'cross-site'))) {
    return reply.code(403).send({ statusCode: 403, message: 'Untrusted request origin' });
  }
});

app.setGlobalPrefix('api', { exclude: ['v1/chat/completions', 'v1/models'] });
app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
app.enableShutdownHooks();
// Open every database connection before taking traffic, or the first burst after a deploy pays for it.
const db = app.get(DataSource);
await Promise.all(Array.from({ length: env.dbConnections }, () => db.query('SELECT pg_sleep(0.05)')));
await app.listen(env.port, process.env.HOST ?? '0.0.0.0');
