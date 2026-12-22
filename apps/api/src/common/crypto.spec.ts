import { hashPassword, randomToken, sha256, verifyPassword } from './crypto.js';

describe('passwords', () => {
  it('accepts the right password and rejects a wrong one', async () => {
    const stored = await hashPassword('correct horse');
    expect(await verifyPassword('correct horse', stored)).toBe(true);
    expect(await verifyPassword('wrong horse', stored)).toBe(false);
  });

  it('gives equal passwords different hashes', async () => {
    expect(await hashPassword('same')).not.toBe(await hashPassword('same'));
  });
});

describe('tokens', () => {
  it('are unique, and hash the same way every time', () => {
    const token = randomToken();
    expect(token).not.toBe(randomToken());
    expect(sha256(token)).toBe(sha256(token));
    expect(sha256(token)).not.toContain(token);
  });
});
