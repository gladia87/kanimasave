import { createHash } from 'node:crypto';
import { Errors } from '../common/errors.js';
import type { PrismaService } from '../prisma/prisma.service.js';

function stable(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stable(obj[k])}`)
    .join(',')}}`;
}

export function requestHash(payload: unknown): string {
  return createHash('sha256').update(stable(payload)).digest('hex');
}

export interface StoredOperation<T> {
  status: 'APPLIED' | 'DUPLICATE' | 'REJECTED' | 'CONFLICT';
  result: T;
}

/**
 * Idempotencia (§3.2): misma clave + mismo payload → resultado original;
 * misma clave + payload distinto → 409 IDEMPOTENCY_KEY_REUSED.
 */
export async function findIdempotent<T>(
  prisma: PrismaService,
  id: string,
  hash: string,
): Promise<StoredOperation<T> | null> {
  const op = await prisma.syncOperation.findUnique({ where: { id } });
  if (!op) return null;
  if (op.requestHash !== hash)
    throw Errors.conflict('IDEMPOTENCY_KEY_REUSED', 'La clave de idempotencia ya se usó con otro contenido.');
  return { status: op.status, result: op.result as T };
}
