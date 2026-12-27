import { readFile } from 'node:fs/promises';
import { Injectable, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { Tokenizer } from '@huggingface/tokenizers';
import type { InferenceSession } from 'onnxruntime-node';

const directory = new URL('../../../.models/', import.meta.url);
const read = async (name: string) => JSON.parse(await readFile(new URL(name, directory), 'utf8')) as Record<string, unknown>;

/** CPU inference only. No prompt, model credential or network request leaves this process. */
@Injectable()
export class EmbeddingService implements OnApplicationBootstrap, OnApplicationShutdown {
  private tokenizer?: Tokenizer;
  private session?: InferenceSession;
  private active = 0;

  async onApplicationBootstrap(): Promise<void> {
    try {
      if (process.env.SERVICE_ROLE === 'worker' || process.env.SERVICE_ROLE === 'agent') return;
      process.env.ORT_DISABLE_TELEMETRY = '1';
      const { InferenceSession } = await import('onnxruntime-node');
      this.tokenizer = new Tokenizer(await read('tokenizer.json'), await read('tokenizer_config.json'));
      this.session = await InferenceSession.create(await readFile(new URL('model_quantized.onnx', directory)), {
        intraOpNumThreads: 2, interOpNumThreads: 1, executionProviders: ['cpu'],
      });
    } catch {
      console.warn(JSON.stringify({ event: 'embeddings_unavailable', action: 'Run npm run model:setup and restart the API' }));
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.session?.release();
  }

  ready(): boolean {
    return Boolean(this.session);
  }

  async encode(question: string): Promise<number[] | null> {
    if (!this.session || !this.tokenizer || this.active >= 16) return null;
    this.active++;
    try {
      const { Tensor } = await import('onnxruntime-node');
      const { ids, attention_mask } = this.tokenizer.encode(question);
      if (!ids.length || ids.length > 256 || ids.includes(100)) return null; // [UNK] can hide distinct entities
      const tensor = (values: number[]) => new Tensor('int64', BigInt64Array.from(values, BigInt), [1, ids.length]);
      const result = await this.session.run({
        input_ids: tensor(ids), attention_mask: tensor(attention_mask), token_type_ids: tensor(ids.map(() => 0)),
      });
      // Single unpadded sentence. Mean-pool the token vectors and L2-normalize for cosine similarity.
      const vector: number[] = Array(384).fill(0);
      const data = result.last_hidden_state.data as Float32Array;
      for (let i = 0; i < data.length; i++) vector[i % vector.length] += data[i] / ids.length;
      const norm = Math.hypot(...vector);
      return norm ? vector.map((x) => x / norm) : null;
    } finally {
      this.active--;
    }
  }
}
