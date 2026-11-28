// Driver for the diff-speed entry: read the cases, answer each one with
// the fast diff in solve.js, and write the answers out.
//
// The harness runs `node /bot/main.ts` with a read-only input directory
// holding cases.json and a writable output directory. When run locally
// those two directories are named by MAKEFUN_INPUT_DIR and
// MAKEFUN_OUTPUT_DIR instead, falling back to /input and /output.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { setFlagsFromString } from 'node:v8';
import { run } from './solve.js';

// Keep V8's incremental marking off while the diff runs, the way the
// house baseline does: one long marking pass is cheaper than many
// small ones when the whole job is a single hot loop over the cases.
setFlagsFromString('--no-incremental-marking');

const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// cases.json is a JSON array of {"id", "input"}; each input is
// { old, new }, the two texts to diff. The answers file is a JSON
// array of the answers, one per case, in the cases' order, each
// answer the single patch string run() returns for that case.
const cases = JSON.parse(readFileSync(join(inputDir, 'cases.json'), 'utf8'));
const answers = cases.map((c) => run(c.input));

mkdirSync(outputDir, { recursive: true });
writeFileSync(join(outputDir, 'answers.json'), JSON.stringify(answers));

