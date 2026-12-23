import type { Redis } from 'ioredis';
import type { Trace } from './trace.entity.js';
import { recorderLimits, TraceRecorder } from './trace.recorder.js';
import type { TracesService } from './traces.service.js';

const original = { ...recorderLimits };
let sent: string[];
let saved: Trace[];
let redisDown: boolean;
let postgresDown: boolean;

const redis = {
  pipeline() {
    const events: string[] = [];
    return {
      xadd: (...parts: string[]) => events.push(parts.at(-1)!),
      exec: () => {
        if (redisDown) return Promise.resolve(events.map(() => [new Error('down'), null]));
        sent.push(...events);
        return Promise.resolve(events.map(() => [null, 'id']));
      },
    };
  },
} as unknown as Redis;
const service = {
  save: (traces: Trace[]) => {
    if (postgresDown) return Promise.reject(new Error('down'));
    saved.push(...traces);
    return Promise.resolve();
  },
} as unknown as TracesService;
const trace = (n: number) => ({ request_id: String(n) }) as Trace;
let recorder: TraceRecorder;

beforeEach(() => {
  Object.assign(recorderLimits, original);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  sent = [];
  saved = [];
  redisDown = postgresDown = false;
  recorder = new TraceRecorder(redis, service);
});

it('sends everything in batches', async () => {
  recorderLimits.batch = 2;
  for (let i = 0; i < 5; i++) recorder.record(trace(i));
  await recorder.flush();
  expect(sent).toHaveLength(5);
  await recorder.flush();
  expect(sent).toHaveLength(5);
});

it('writes to Postgres when Redis is down', async () => {
  redisDown = true;
  recorder.record(trace(1));
  await recorder.flush();
  expect(saved).toEqual([trace(1)]);
});

it('keeps traces while both are down, and drops only what does not fit', async () => {
  recorderLimits.buffer = 3;
  redisDown = postgresDown = true;
  for (let i = 0; i < 5; i++) recorder.record(trace(i));
  await recorder.flush();
  redisDown = false;
  await recorder.flush();
  expect(sent.map((event) => (JSON.parse(event) as Trace).request_id)).toEqual(['0', '1', '2']);
  expect(console.error).toHaveBeenLastCalledWith(JSON.stringify({ event: 'traces_dropped', count: 2 }));
});
