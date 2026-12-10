#!/usr/bin/env node
// Modified by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md
import { readFileSync, writeFileSync } from 'node:fs';

const pidFile = process.env.STUDIO_VERIFY_PID_FILE;
if (pidFile && process.argv[1]?.endsWith('/server/index.ts')) {
  // The Node child runs Express. npm and tsx each have a separate PID.
  const stat = readFileSync('/proc/self/stat', 'utf8');
  const startTime = stat.slice(stat.lastIndexOf(') ') + 2).split(' ')[19];
  writeFileSync(pidFile, `${process.pid} ${startTime}\n`);
}
