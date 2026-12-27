import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

// MiniLM is needed for semantic hits. Never fetch code or weights on the request path.
const revision = '751bff37182d3f1213fa05d7196b954e230abad9';
const base = `https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/${revision}`;
const directory = fileURLToPath(new URL('../.models/', import.meta.url));
const files = {
  'onnx/model_quantized.onnx': 'afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1',
  'tokenizer.json': 'da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0',
  'tokenizer_config.json': '9261e7d79b44c8195c1cada2b453e55b00aeb81e907a6664974b4d7776172ab3',
};
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
await mkdir(directory, { recursive: true });
for (const [path, hash] of Object.entries(files)) {
  const destination = join(directory, path.split('/').at(-1));
  const local = await readFile(destination).catch(() => null);
  if (!local || digest(local) !== hash) {
    const res = await fetch(`${base}/${path}`, { signal: AbortSignal.timeout(120_000) });
    if (!res.ok) throw Error(`Download failed for ${path} (HTTP ${res.status})`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (digest(bytes) !== hash) throw Error(`Checksum failed for ${path}`);
    await writeFile(`${destination}.tmp`, bytes);
    await rename(`${destination}.tmp`, destination);
  }
  console.log(`Verified ${path}`);
}
