import { BASE } from '../lib/client.mjs';

const target = new URL(BASE);
if (target.origin !== BASE || !['localhost', '127.0.0.1'].includes(target.hostname)) throw Error('Offline QA requires a loopback origin');
const health = await fetch(BASE + '/api/health', { redirect: 'error', signal: AbortSignal.timeout(5000) });
if ((await health.json()).simulated !== true) throw Error('Start the isolated offline gateway with npm run qa:api');
