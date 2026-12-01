/** Hands an extraction result from the voice screen to the confirm screen without a second API call. */
import type { ExtractionResult } from './types';

const cache = new Map<string, ExtractionResult>();
export const extractionCache = {
  set: (visitId: string, r: ExtractionResult) => cache.set(visitId, r),
  take: (visitId: string) => {
    const r = cache.get(visitId);
    cache.delete(visitId);
    return r ?? null;
  },
};
