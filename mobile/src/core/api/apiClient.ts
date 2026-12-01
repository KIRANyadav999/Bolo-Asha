/**
 * HTTP client for the Bolo ASHA backend. Adds the bearer token from secure storage, a timeout,
 * and maps failures to typed errors so callers can decide: retry later, ask the user, or give up.
 * The app never talks to Sarvam or an LLM directly — only to our backend.
 */
import { appConfig } from '@/core/config/appConfig';
import { tokenStorage } from '@/core/security/secureStorage';

export type ApiErrorKind =
  | 'NOT_CONFIGURED' // no backend URL configured
  | 'NETWORK' // offline / DNS / connection reset / timeout
  | 'UNAUTHORIZED'
  | 'SERVER' // 5xx
  | 'CLIENT' // 4xx other than 401
  | 'PROVIDER_NOT_CONFIGURED'; // backend has no Sarvam / LLM key

export class ApiError extends Error {
  constructor(
    public readonly kind: ApiErrorKind,
    message: string,
    public readonly status?: number,
    public readonly code?: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
  /** Worth retrying later with backoff. */
  get retryable() {
    return this.kind === 'NETWORK' || this.kind === 'SERVER' || (this.status === 429);
  }
}

/** Listeners notified when the server rejects our token (expired / server secret rotated). */
const unauthorizedListeners = new Set<() => void>();
export function onUnauthorized(listener: () => void): () => void {
  unauthorizedListeners.add(listener);
  return () => unauthorizedListeners.delete(listener);
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT';
  body?: unknown;
  formData?: FormData;
  timeoutMs?: number;
  auth?: boolean;
}

export async function apiRequest<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  if (!appConfig.apiBaseUrl) throw new ApiError('NOT_CONFIGURED', 'Backend URL is not configured');
  if (!__DEV__ && !appConfig.apiBaseUrl.startsWith('https://')) {
    // Production builds must use TLS for patient data.
    throw new ApiError('NOT_CONFIGURED', 'Backend URL must use https in production');
  }
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (opts.auth !== false) {
    const token = await tokenStorage.get();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  let body: BodyInit | undefined;
  if (opts.formData) body = opts.formData;
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? appConfig.requestTimeoutMs);
  let res: Response;
  try {
    res = await fetch(`${appConfig.apiBaseUrl}/api/v1${path}`, { method: opts.method ?? 'GET', headers, body, signal: controller.signal });
  } catch (e) {
    throw new ApiError('NETWORK', e instanceof Error ? e.message : 'Network error');
  } finally {
    clearTimeout(timer);
  }

  const json = await res.json().catch(() => null);
  if (res.ok) return json as T;

  const code: string | undefined = json?.error?.code;
  const message: string = json?.error?.message ?? `HTTP ${res.status}`;
  if (code === 'SPEECH_PROVIDER_NOT_CONFIGURED' || code === 'LLM_PROVIDER_NOT_CONFIGURED') {
    throw new ApiError('PROVIDER_NOT_CONFIGURED', message, res.status, code);
  }
  if (res.status === 401) {
    if (opts.auth !== false) {
      await tokenStorage.clear();
      unauthorizedListeners.forEach((l) => l());
    }
    throw new ApiError('UNAUTHORIZED', message, res.status, code);
  }
  if (res.status >= 500 || res.status === 429) throw new ApiError('SERVER', message, res.status, code, json?.error?.details);
  throw new ApiError('CLIENT', message, res.status, code, json?.error?.details);
}
