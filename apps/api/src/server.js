// API entry point: load root .env, validate config, then listen on localhost.

import { loadEnv, readConfig } from '@syntra/shared-config';
import { createApp } from './app.js';

const HOST = '127.0.0.1';

function main() {
  const { rootDir, loaded } = loadEnv();
  const config = readConfig(process.env);
  const server = createApp(config);

  server.listen(config.ports.api, HOST, () => {
    console.log(
      `[api] ${config.app.name} listening on http://${HOST}:${config.ports.api} ` +
        `(env=${config.app.env}, root=${rootDir}, loadedKeys=${loaded.length})`,
    );
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main();
