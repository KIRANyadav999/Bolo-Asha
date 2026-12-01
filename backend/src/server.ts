import 'dotenv/config';
import { createApp } from './app';
import { buildDeps } from './container';
import { ConfigError, loadConfig } from './lib/env';
import { createLogger } from './lib/logger';

async function main() {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(err instanceof ConfigError ? err.message : err);
    process.exit(1);
  }
  const logger = createLogger(config.logLevel);
  for (const w of config.warnings) logger.warn(w);

  const { deps, prisma } = buildDeps(config, logger);
  const app = createApp(deps);
  const server = app.listen(config.port, () => {
    logger.info(
      {
        port: config.port,
        env: config.nodeEnv,
        speechProvider: deps.speech.configured ? deps.speech.name : 'not_configured',
        llmProvider: deps.extraction.configured ? `${config.llm.provider} (${config.llm.model})${config.groq.apiKey ? ' + groq backup' : ''}` : 'not_configured',
      },
      'Bolo ASHA backend listening',
    );
  });

  const shutdown = (signal: string) => {
    logger.info({ signal }, 'shutting down');
    server.close(() => {
      prisma.$disconnect().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

void main();
