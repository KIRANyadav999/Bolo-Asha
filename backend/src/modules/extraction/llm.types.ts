export interface LlmRequest {
  system: string;
  user: string;
  maxTokens?: number;
  /** Optional JSON Schema; providers that support structured output enforce it. */
  jsonSchema?: { name: string; schema: Record<string, unknown> };
}

export interface LlmProvider {
  readonly name: string;
  readonly model: string | null;
  readonly configured: boolean;
  complete(req: LlmRequest): Promise<string>;
}
