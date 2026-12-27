import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const file = fileURLToPath(new URL('.env.smoke', import.meta.url));
const secret = () => randomBytes(24).toString('hex');
if (!existsSync(file)) {
  writeFileSync(file, `POSTGRES_PASSWORD=${secret()}
TOMATO_DB_PASSWORD=${secret()}
REDIS_PASSWORD=${secret()}
`, { mode: 0o600, flag: 'wx' });
}
// Another name and port let a second stack run beside the first.
const project = process.env.QA_PROJECT ?? 'tomato-container-qa';
const port = process.env.QA_CONTAINER_PORT ?? '3100';
// Environment overrides are deliberate. A developer's existing settings must never point
// this local smoke test at a live origin, a real provider key or a production project.
const env = {
  PATH: process.env.PATH, HOME: process.env.HOME, USER: process.env.USER, TMPDIR: process.env.TMPDIR,
  API_IMAGE: `${project}-api:local`, WEB_IMAGE: `${project}-web:local`, SITE_ADDRESS: ':80',
  PUBLIC_ORIGINS: `http://localhost:${port},http://127.0.0.1:${port}`, EDGE_BIND: '127.0.0.1', HTTP_PORT: port, HTTPS_PORT: String(Number(port) + 343),
  SEED_ADMIN_EMAIL: 'admin@tomato.test', SEED_ADMIN_PASSWORD: 'LocalAdminQA12345',
  SEED_DEMO_USERS: 'true', SEED_TEAM_PASSWORD: 'LocalMemberQA12345', USD_INR: '93', DAILY_CAP_INR: '200',
};
const commands = {
  check: ['config', '--quiet'], build: ['build', 'bootstrap','web'],
  start: ['up', '--no-build', '--pull', 'never', '--detach', '--wait', '--wait-timeout', '130'],
  stop: ['down'], status: ['ps', '-a'], logs: ['logs', '--tail', '30', 'bootstrap', 'api', 'web', 'edge', 'redis', 'worker', 'database'],
};
const command = process.argv[2] ?? 'check';
if (!Object.hasOwn(commands, command)) throw Error('Choose check, build, start, stop, status or logs');
const result = spawnSync('docker', [
  'compose', '--project-name', project, '--env-file', file,
  '-f', 'compose.production.yml', '-f', 'testing/local/compose.qa.yml', ...commands[command],
], { cwd: root, env, stdio: 'inherit' });
process.exitCode = result.status ?? 1;
