#!/usr/bin/env -S node --conditions=production
// The data image's entry point: `<masterVersion> [options]` as `hd data`
// takes them, or `sweep …`; the orchestrator runs both as Hangar jobs.
import { log } from '@holodori/core';

import { dataCommand, runDataMain } from './command.ts';
import {
  runSweepMain,
  SWEEP_TIMEOUT_MS,
  sweepCommand,
} from './sweep/command.ts';

const [first, ...rest] = process.argv.slice(2);
if (first === 'sweep') {
  setTimeout(() => {
    log('error', 'sweep took too long', { timeoutMs: SWEEP_TIMEOUT_MS });
    process.exit(1);
  }, SWEEP_TIMEOUT_MS).unref();
  process.exitCode = await runSweepMain(
    { env: process.env, log, sweep: sweepCommand },
    rest,
  );
} else
  process.exitCode = await runDataMain(
    { data: dataCommand, env: process.env, log },
    process.argv.slice(2),
  );
