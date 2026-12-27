// A second independent gateway on a loopback port to verify cross-process invalidation.
import './environment.mjs';
process.env.PORT = '8083';
process.env.EVAL_WORKER = 'off';
await import('../../apps/api/dist/main.js');
