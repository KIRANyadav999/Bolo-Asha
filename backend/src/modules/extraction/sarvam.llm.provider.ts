/**
 * Structured extraction with Sarvam's chat model (default sarvam-105b, tuned for Indian languages),
 * through the official `sarvamai` SDK. Uses the same server-side SARVAM_API_KEY as speech-to-text.
 * Reasoning is turned off: extraction needs a direct JSON answer, low latency and low cost.
 */
import { SarvamAI, SarvamAIClient, SarvamAIError, SarvamAITimeoutError } from 'sarvamai';
import { AppError } from '../../lib/errors';
import type { LlmProvider, LlmRequest } from './llm.types';

export class SarvamLlmProvider implements LlmProvider {
  readonly name = 'sarvam';
  readonly configured = true;
  private readonly client: SarvamAIClient;

  constructor(private readonly opts: { apiKey: string; model: string; timeoutMs: number }, client?: SarvamAIClient) {
    this.client = client ?? new SarvamAIClient({ apiSubscriptionKey: opts.apiKey });
  }

  get model() {
    return this.opts.model;
  }

  async complete(req: LlmRequest): Promise<string> {
    try {
      const messages = [
        { role: 'system' as const, content: req.system },
        { role: 'user' as const, content: req.user },
      ];
      const requestOptions = { timeoutInSeconds: Math.ceil(this.opts.timeoutMs / 1000), maxRetries: 1 };
      if (req.jsonSchema) {
        // V2 endpoint supports structured output: the model is constrained to our JSON Schema.
        const res = await this.client.chat.completionsV2(
          {
            model: this.opts.model as SarvamAI.V2ModelIds,
            temperature: 0,
            max_tokens: req.maxTokens ?? 2048,
            reasoning_effort: null as unknown as undefined,
            response_format: { type: 'json_schema', json_schema: { name: req.jsonSchema.name, schema: req.jsonSchema.schema, strict: true } },
            messages,
          },
          requestOptions,
        );
        return String(res.choices?.[0]?.message?.content ?? '');
      }
      const res = await this.client.chat.completions(
        {
          model: this.opts.model as SarvamAI.SarvamModelIds,
          temperature: 0,
          max_tokens: req.maxTokens ?? 2048,
          // Docs: on sarvam-105b reasoning is on by default; null disables it.
          reasoning_effort: null as unknown as undefined,
          messages,
        },
        requestOptions,
      );
      return String(res.choices?.[0]?.message?.content ?? '');
    } catch (err) {
      if (err instanceof SarvamAITimeoutError) throw new AppError(504, 'LLM_PROVIDER_TIMEOUT', 'Sarvam did not respond in time');
      if (err instanceof SarvamAIError) {
        if (err.statusCode === 429) throw new AppError(503, 'LLM_PROVIDER_RATE_LIMITED', 'Sarvam rate limit exceeded');
        if (err.statusCode === 401 || err.statusCode === 403) throw new AppError(502, 'LLM_PROVIDER_AUTH_FAILED', 'Sarvam rejected the server credentials');
        throw new AppError(502, 'LLM_PROVIDER_ERROR', `Sarvam returned ${err.statusCode ?? 'an error'}`);
      }
      throw new AppError(502, 'LLM_PROVIDER_UNREACHABLE', 'Could not reach Sarvam');
    }
  }
}
