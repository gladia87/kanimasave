import {
  HttpClient,
  HttpErrorResponse,
  HttpParams,
  type HttpInterceptorFn,
} from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { ApiEnvelope, ApiErrorBody } from '@kanimasave/shared';
import { firstValueFrom } from 'rxjs';

export const API_BASE = '/api/v1';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
    readonly requestId?: string,
  ) {
    super(message);
  }
}

let csrfToken = '';
export function setCsrfToken(t: string): void {
  csrfToken = t;
}

/** Cookies de sesión HttpOnly + cabecera CSRF en escrituras. Nunca tokens en localStorage. */
export const csrfInterceptor: HttpInterceptorFn = (req, next) => {
  const mutating = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
  return next(
    req.clone({
      withCredentials: true,
      setHeaders: mutating && csrfToken ? { 'X-CSRF-Token': csrfToken } : {},
    }),
  );
};

type Params = Record<string, string | number | boolean | null | undefined>;

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);

  private params(p?: Params): HttpParams {
    let hp = new HttpParams();
    for (const [k, v] of Object.entries(p ?? {}))
      if (v !== undefined && v !== null && v !== '') hp = hp.set(k, String(v));
    return hp;
  }

  private async run<T>(obs: Promise<ApiEnvelope<T>>): Promise<T> {
    try {
      return (await obs).data;
    } catch (e) {
      throw toApiError(e);
    }
  }

  get<T>(path: string, params?: Params): Promise<T> {
    return this.run(
      firstValueFrom(
        this.http.get<ApiEnvelope<T>>(API_BASE + path, { params: this.params(params) }),
      ),
    );
  }

  post<T>(path: string, body: unknown = {}, headers?: Record<string, string>): Promise<T> {
    return this.run(
      firstValueFrom(this.http.post<ApiEnvelope<T>>(API_BASE + path, body, { headers })),
    );
  }

  patch<T>(path: string, body: unknown = {}): Promise<T> {
    return this.run(firstValueFrom(this.http.patch<ApiEnvelope<T>>(API_BASE + path, body)));
  }

  delete<T>(path: string): Promise<T> {
    return this.run(firstValueFrom(this.http.delete<ApiEnvelope<T>>(API_BASE + path)));
  }

  async getText(path: string, params?: Params): Promise<Blob> {
    try {
      return await firstValueFrom(
        this.http.get(API_BASE + path, { params: this.params(params), responseType: 'blob' }),
      );
    } catch (e) {
      throw toApiError(e);
    }
  }

  async upload<T>(path: string, form: FormData): Promise<T> {
    return this.run(firstValueFrom(this.http.post<ApiEnvelope<T>>(API_BASE + path, form)));
  }
}

export function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  if (e instanceof HttpErrorResponse) {
    const body = e.error as ApiErrorBody | null;
    if (body?.error)
      return new ApiError(
        e.status,
        body.error.code,
        body.error.message,
        body.error.details,
        body.error.requestId,
      );
    if (e.status === 0) return new ApiError(0, 'NETWORK', 'Sin conexión con el servidor.');
    return new ApiError(e.status, `HTTP_${e.status}`, e.message);
  }
  return new ApiError(0, 'UNKNOWN', (e as Error)?.message ?? 'Error desconocido');
}

export const uuid = (): string => crypto.randomUUID();
