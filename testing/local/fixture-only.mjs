// Mounted only in isolated QA containers. The Docker network also has no external route.
const native = globalThis.fetch;
globalThis.fetch = (url, init) => {
  if (String(url) === 'http://127.0.0.1:8080/api/health') return native(url, init);
  const credential = new Headers(init?.headers).get('authorization');
  if (!['Bearer local-groq', 'Bearer local-gemini'].includes(credential) || !String(url).endsWith('/chat/completions')) {
    throw Error('External access disabled during container QA');
  }
  return native('http://providers:8082/chat/completions', { ...init, redirect: 'error' });
};
