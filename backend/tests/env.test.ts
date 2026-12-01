import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../src/lib/env';

describe('env config', () => {
  it('refuses a missing JWT_SECRET in production', () => {
    expect(() => loadConfig({ NODE_ENV: 'production', DATABASE_URL: 'postgresql://x' })).toThrow(ConfigError);
  });
  it('refuses a short JWT_SECRET in production', () => {
    expect(() => loadConfig({ NODE_ENV: 'production', DATABASE_URL: 'postgresql://x', JWT_SECRET: 'short' })).toThrow(/32/);
  });
  it('allows a missing secret in development but warns and generates a random one', () => {
    const c = loadConfig({ NODE_ENV: 'development' });
    expect(c.jwtSecret.length).toBeGreaterThanOrEqual(32);
    expect(c.warnings.join(' ')).toMatch(/JWT_SECRET/);
  });
  it('defaults AI providers to not configured and Sarvam model to saaras:v4', () => {
    const c = loadConfig({ NODE_ENV: 'development', SARVAM_API_KEY: '', LLM_PROVIDER: '' });
    expect(c.sarvam.apiKey).toBeUndefined();
    expect(c.sarvam.model).toBe('saaras:v4');
    expect(c.llm.provider).toBe('none');
  });
  it('rejects an invalid LLM_PROVIDER', () => {
    expect(() => loadConfig({ LLM_PROVIDER: 'magic' })).toThrow(ConfigError);
  });
});
