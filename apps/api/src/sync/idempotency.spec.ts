import { describe, expect, it } from 'vitest';
import { requestHash } from './idempotency.js';

describe('hash de idempotencia', () => {
  it('es estable frente al orden de claves', () => {
    expect(requestHash({ a: 1, b: [1, 2], c: { x: 1, y: 2 } })).toBe(
      requestHash({ c: { y: 2, x: 1 }, b: [1, 2], a: 1 }),
    );
  });
  it('distingue contenidos distintos y orden de arrays', () => {
    expect(requestHash({ dogIds: ['a', 'b'] })).not.toBe(requestHash({ dogIds: ['b', 'a'] }));
    expect(requestHash({ a: 1 })).not.toBe(requestHash({ a: 2 }));
  });
  it('ignora claves undefined', () => {
    expect(requestHash({ a: 1, b: undefined })).toBe(requestHash({ a: 1 }));
  });
});
