import { AppError } from '../../lib/errors';
import type { LlmProvider, LlmRequest } from './llm.types';

export class LlmNotConfiguredError extends AppError {
  constructor() {
    super(503, 'LLM_PROVIDER_NOT_CONFIGURED', 'Structured extraction is not configured on this server (LLM_PROVIDER / LLM_API_KEY / LLM_MODEL). Enter values manually.');
  }
}

export class NotConfiguredLlmProvider implements LlmProvider {
  readonly name = 'none';
  readonly model = null;
  readonly configured = false;
  async complete(): Promise<string> {
    throw new LlmNotConfiguredError();
  }
}

interface HttpOpts {
  apiKey: string;
  model: string;
  baseUrl?: string;
  timeoutMs: number;
  /** Send response_format json_schema when the request carries a schema (OpenAI / Groq structured output). */
  structuredOutput?: boolean;
  /** Extra provider-specific body fields, e.g. { reasoning_effort: 'low' } for gpt-oss on Groq. */
  extraBody?: Record<string, unknown>;
  name?: string;
}

async function postJson(url: string, headers: Record<string, string>, body: unknown, timeoutMs: number, fetchImpl: typeof fetch) {
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err: any) {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') throw new AppError(504, 'LLM_PROVIDER_TIMEOUT', 'LLM provider did not respond in time');
    throw new AppError(502, 'LLM_PROVIDER_UNREACHABLE', 'Could not reach LLM provider');
  }
  if (res.status === 429) throw new AppError(503, 'LLM_PROVIDER_RATE_LIMITED', 'LLM provider rate limit exceeded');
  if (res.status === 401 || res.status === 403) throw new AppError(502, 'LLM_PROVIDER_AUTH_FAILED', 'LLM provider rejected the server credentials');
  if (!res.ok) throw new AppError(502, 'LLM_PROVIDER_ERROR', `LLM provider returned ${res.status}`);
  return (await res.json()) as any;
}

/** Anthropic Messages API: POST {base}/v1/messages */
export class AnthropicLlmProvider implements LlmProvider {
  readonly name = 'anthropic';
  readonly configured = true;
  constructor(private readonly opts: HttpOpts, private readonly fetchImpl: typeof fetch = fetch) {}
  get model() {
    return this.opts.model;
  }
  async complete(req: LlmRequest): Promise<string> {
    const base = (this.opts.baseUrl ?? 'https://api.anthropic.com').replace(/\/$/, '');
    const data = await postJson(
      `${base}/v1/messages`,
      { 'x-api-key': this.opts.apiKey, 'anthropic-version': '2023-06-01' },
      {
        model: this.opts.model,
        max_tokens: req.maxTokens ?? 2048,
        temperature: 0,
        system: req.system,
        messages: [{ role: 'user', content: req.user }],
      },
      this.opts.timeoutMs,
      this.fetchImpl,
    );
    const text = Array.isArray(data?.content)
      ? data.content.filter((b: any) => b?.type === 'text').map((b: any) => b.text).join('')
      : '';
    return text;
  }
}

/** Any OpenAI-compatible server: POST {base}/chat/completions */
export class OpenAICompatibleLlmProvider implements LlmProvider {
  readonly configured = true;
  constructor(private readonly opts: HttpOpts, private readonly fetchImpl: typeof fetch = fetch) {}
  get name() {
    return this.opts.name ?? 'openai_compatible';
  }
  get model() {
    return this.opts.model;
  }
  async complete(req: LlmRequest): Promise<string> {
    const base = (this.opts.baseUrl ?? 'https://api.openai.com/v1').replace(/\/$/, '');
    const data = await postJson(
      `${base}/chat/completions`,
      { authorization: `Bearer ${this.opts.apiKey}` },
      {
        model: this.opts.model,
        temperature: 0,
        max_tokens: req.maxTokens ?? 2048,
        messages: [
          { role: 'system', content: req.system },
          { role: 'user', content: req.user },
        ],
        ...(this.opts.structuredOutput && req.jsonSchema
          ? { response_format: { type: 'json_schema', json_schema: { name: req.jsonSchema.name, schema: req.jsonSchema.schema, strict: true } } }
          : {}),
        ...(this.opts.extraBody ?? {}),
      },
      this.opts.timeoutMs,
      this.fetchImpl,
    );
    return String(data?.choices?.[0]?.message?.content ?? '');
  }
}

/** Primary LLM with a backup on provider-side failures (timeouts, 5xx, rate limits, auth). */
export class FallbackLlmProvider implements LlmProvider {
  readonly configured = true;
  private lastUsed: LlmProvider;
  constructor(private readonly primary: LlmProvider, private readonly backup: LlmProvider, private readonly onFallback?: (err: unknown) => void) {
    this.lastUsed = primary;
  }
  get name() {
    return this.lastUsed.name;
  }
  get model() {
    return this.lastUsed.model;
  }
  async complete(req: LlmRequest): Promise<string> {
    try {
      this.lastUsed = this.primary;
      return await this.primary.complete(req);
    } catch (err) {
      if (err instanceof AppError && err.status < 500) throw err;
      this.onFallback?.(err);
      this.lastUsed = this.backup;
      return this.backup.complete(req);
    }
  }
}
