#!/usr/bin/env -S node --conditions=production
import { log } from '@holodori/core';
import { readFile } from 'node:fs/promises';

import { runOrchestratorCli } from './cli.ts';
import { orchestrateCommand } from './command.ts';
import { deployContainerCommand } from './deploy.ts';

process.exitCode = await runOrchestratorCli(
  {
    deployContainer: deployContainerCommand,
    env: process.env,
    log,
    orchestrate: orchestrateCommand,
    readFile: (path) => readFile(path, 'utf8'),
    stderr: (text) => process.stderr.write(text),
    stdout: (text) => process.stdout.write(text),
  },
  process.argv.slice(2),
);
