/**
 * Chooses an extraction provider: cloud LLM (via backend) when online and configured,
 * otherwise the deterministic local rules. The fallback is announced to the worker; local
 * extraction is never presented as equivalent to the cloud result.
 */
import { CloudLlmExtractionProvider, ExtractionUnavailableError } from './CloudLlmExtractionProvider';
import { LocalRuleExtractionProvider } from './LocalRuleExtractionProvider';
import type { ExtractionResult } from './types';

const cloud = new CloudLlmExtractionProvider();
const local = new LocalRuleExtractionProvider();

export async function extractVisit(input: { transcript: string; languageCode: string; today: string; category?: string }): Promise<ExtractionResult> {
  if (await cloud.isAvailable()) {
    try {
      return await cloud.extract(input);
    } catch (e) {
      const res = await local.extract(input);
      const reason = e instanceof ExtractionUnavailableError ? e.reason : 'error';
      return { ...res, notices: ['confirm.cloudUnavailable', `(${reason})`, ...res.notices] };
    }
  }
  return local.extract(input);
}
