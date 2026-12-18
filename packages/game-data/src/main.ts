#!/usr/bin/env -S node --conditions=production
// The data image's entry point: `<masterVersion> [options]` as `hd data`
// takes them; the orchestrator runs it as a Hangar job.
import { log } from '@holodori/core';

import { dataCommand, runDataMain } from './command.ts';

process.exitCode = await runDataMain(
  { data: dataCommand, env: process.env, log },
  process.argv.slice(2),
);
