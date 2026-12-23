import type { log } from '@holodori/core';
import type { Hono } from 'hono';

import { serve } from '@hono/node-server';

import { errorText } from './log.ts';

// The app's own variables do not matter here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyApp = Hono<any>;

export interface RunServiceOptions {
  app: AnyApp;
  /** Runs once the last request is answered: stop timers, close connections. */
  close: () => Promise<void>;
  /**
   * What only other services in the cluster may use, on a port of its own: a
   * network policy lets those in by port, it cannot see paths.
   */
  internal?: { app: AnyApp; port: number };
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
  const servers = [
    options,
    ...(options.internal ? [options.internal] : []),
  ].map(({ app, port }) =>
    serve({ fetch: app.fetch, port }, (info) =>
      log('info', `${name} listening`, { port: info.port, revision }),
    ),
  );
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    const closed = servers.map(
      (server) => new Promise((resolve) => server.close(resolve)),
    );
    Promise.all(closed)
      .then(options.close)
      .then(
        () => process.exit(0),
        (error: unknown) => {
          log('error', `${name} did not close cleanly`, {
            error: errorText(error),
          });
          process.exit(1);
        },
      );
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
