import type { ApiEnvelope, ApiErrorBody } from '@kanimasave/shared';

export const API = '/api/v1';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
  get isNetwork(): boolean {
    return this.status === 0;
  }
}

let csrf = '';
let deviceId = '';
export const setCsrf = (t: string) => (csrf = t);
export const setDeviceId = (d: string) => (deviceId = d);

/**
 * Cliente HTTP mínimo con cookie de sesión, CSRF, X-Device-Id y timeout.
 * `X-Client-App: field` hace que la API use la cookie de sesión propia de la app de campo, separada
 * de la de la plataforma web: así iniciar sesión en una no invalida la sesión de la otra.
 */
export async function api<T>(
  path: string,
  init: {
    method?: string;
    body?: unknown;
    headers?: Record<string, string>;
    timeoutMs?: number;
  } = {},
): Promise<T> {
  const method = init.method ?? 'GET';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), init.timeoutMs ?? 15_000);
  try {
    const res = await fetch(API + path, {
      method,
      credentials: 'include',
      signal: ctrl.signal,
      headers: {
        'X-Client-App': 'field',
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(method !== 'GET' && csrf ? { 'X-CSRF-Token': csrf } : {}),
        ...(deviceId ? { 'X-Device-Id': deviceId } : {}),
        ...init.headers,
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
    const text = await res.text();
    const json = text ? (JSON.parse(text) as ApiEnvelope<T> | ApiErrorBody) : null;
    if (!res.ok) {
      const err = (json as ApiErrorBody | null)?.error;
      throw new ApiError(
        res.status,
        err?.code ?? `HTTP_${res.status}`,
        err?.message ?? res.statusText,
        err?.details,
      );
    }
    return (json as ApiEnvelope<T>).data;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, 'NETWORK', 'Sin conexión con el servidor.');
  } finally {
    clearTimeout(timer);
  }
}

export const uuid = () => crypto.randomUUID();
