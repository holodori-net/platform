import type { log } from '@holodori/core';
import type { Hono } from 'hono';

import { serve } from '@hono/node-server';

import { errorText } from './log.ts';

export interface RunServiceOptions {
  // The app's own variables do not matter here.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  app: Hono<any>;
  /** Runs once the last request is answered: stop timers, close connections. */
  close: () => Promise<void>;
  log: typeof log;
  name: string;
  port: number;
  revision: string;
}

/**
 * Serves the app until SIGTERM or SIGINT, then takes no new connections,
 * finishes the requests in hand and closes what the service holds.
 */
export function runService(options: RunServiceOptions): void {
  const { log, name, revision } = options;
  const server = serve(
    { fetch: options.app.fetch, port: options.port },
    (info) => log('info', `${name} listening`, { port: info.port, revision }),
  );
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    server.close(() => {
      options.close().then(
        () => process.exit(0),
        (error: unknown) => {
          log('error', `${name} did not close cleanly`, {
            error: errorText(error),
          });
          process.exit(1);
        },
      );
    });
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
