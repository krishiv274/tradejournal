import { randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createSecretBox, signState, verifyState } from './crypto.js';

const key = () => randomBytes(32).toString('base64');

describe('createSecretBox (AES-256-GCM)', () => {
  it('round-trips values and never reveals the plaintext', () => {
    const box = createSecretBox(key());
    const sealed = box.seal({ accessToken: 'abc123', n: 1 });
    expect(sealed).toMatch(/^v1\.[\w-]+\.[\w-]+\.[\w-]+$/);
    expect(sealed).not.toContain('abc123');
    expect(box.open(sealed)).toEqual({ accessToken: 'abc123', n: 1 });
  });

  it('uses a fresh IV each time', () => {
    const box = createSecretBox(key());
    expect(box.seal('same')).not.toBe(box.seal('same'));
  });

  it('rejects tampering and the wrong key', () => {
    const box = createSecretBox(key());
    const sealed = box.seal('secret');
    const [v, iv, tag, data] = sealed.split('.');
    const flipped = Buffer.from(data!, 'base64url');
    flipped[0] = flipped[0]! ^ 1;
    expect(() => box.open([v, iv, tag, flipped.toString('base64url')].join('.'))).toThrow();
    expect(() => createSecretBox(key()).open(sealed)).toThrow();
    expect(() => box.open('v2.a.b.c')).toThrow(/unrecognised/);
  });

  it('requires a 32-byte key', () => {
    expect(() => createSecretBox(Buffer.alloc(16).toString('base64'))).toThrow(/32 bytes/);
  });
});

describe('signed OAuth state', () => {
  it('verifies, rejects forgeries and expires', () => {
    const state = signState({ userId: 'u1' }, 'secret-1');
    expect(verifyState<{ userId: string }>(state, 'secret-1')).toMatchObject({ userId: 'u1' });
    expect(verifyState(state, 'secret-2')).toBeNull();
    expect(verifyState(`${state}x`, 'secret-1')).toBeNull();
    expect(verifyState('nodot', 'secret-1')).toBeNull();

    vi.useFakeTimers();
    try {
      const short = signState({ userId: 'u1' }, 'secret-1', 1000);
      vi.advanceTimersByTime(1001);
      expect(verifyState(short, 'secret-1')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
