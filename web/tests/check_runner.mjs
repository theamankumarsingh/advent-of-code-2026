#!/usr/bin/env node
// Execute every non-slow solution through the browser interpreter and compare
// its output with the committed verification cache.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runProgram } from '../public/scripts/runner.js';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runner = JSON.parse(fs.readFileSync(path.join(WEB, 'src', 'data', 'runner.json'), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.join(WEB, 'src', 'data', 'solutions.json'), 'utf8'));

const expected = new Map();
for (const day of manifest.days) {
  for (const script of day.scripts) expected.set(script.filename, script.verification.output);
}

const errors = [];
let ran = 0;
let slowest = { filename: '', ms: 0 };

for (const [day, data] of Object.entries(runner.days)) {
  const manifestDay = manifest.days.find((item) => String(item.day) === day);
  for (const [filename, entry] of Object.entries(data.scripts)) {
    const script = manifestDay?.scripts.find((item) => item.filename === filename);
    if (!script) {
      errors.push(`Day ${day} ${filename}: missing from solutions.json`);
      continue;
    }
    if (!entry.ast) {
      errors.push(`Day ${day} ${filename}: missing AST in runner.json`);
      continue;
    }
    try {
      const result = runProgram(entry.ast, data.input, filename);
      ran += 1;
      if (result.elapsedMs > slowest.ms) slowest = { filename, ms: result.elapsedMs };
      if (result.stdout !== expected.get(filename)) {
        errors.push(
          `Day ${day} ${filename}: browser output ${JSON.stringify(result.stdout)} != verified ${JSON.stringify(expected.get(filename))}`,
        );
      }
      if (!Number.isFinite(result.elapsedMs) || result.elapsedMs < 0) {
        errors.push(`Day ${day} ${filename}: invalid elapsed time ${result.elapsedMs}`);
      }
    } catch (error) {
      errors.push(`Day ${day} ${filename}: interpreter error ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

if (ran !== 13) errors.push(`Expected to run all 13 solved scripts; ran ${ran}`);

if (errors.length) {
  console.error(`FAIL browser runner checks — ${errors.length} issue(s):`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}
console.log(
  `PASS browser runner: ${ran} scripts matched verified outputs, slowest ${slowest.filename} at ${slowest.ms.toFixed(0)} ms`,
);
