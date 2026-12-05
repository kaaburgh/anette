// Trusted corpus preflight. This is NOT a model runner or E000 timing trial.
// Keep this repository and its reference patches outside future agent workspaces.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const corpus = JSON.parse(fs.readFileSync(new URL('./corpus.json', import.meta.url), 'utf8'));
const [name, directory, output] = process.argv.slice(2);
const project = corpus.projects[name];
if (!project || !directory || !output) {
  throw Error('usage: preflight.mjs rust|typescript CHECKOUT OUTPUT.jsonl');
}
const root = fs.realpathSync(directory);
const resultFile = path.resolve(output);
const records = [];
function record(value) {
  records.push(value);
  fs.appendFileSync(resultFile, JSON.stringify(value) + '\n');
  console.log(JSON.stringify(value));
}
function command(args, options = {}) {
  const started = performance.now();
  const r = spawnSync(args[0], args.slice(1), {
    cwd: root,
    encoding: 'utf8',
    timeout: options.timeout ?? 300000,
    maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, CARGO_INCREMENTAL: '1' },
  });
  if (r.error || r.signal || !Number.isInteger(r.status)) {
    throw Error('runner failure: ' + args.join(' ') + ': ' + (r.error || r.signal));
  }
  return {
    status: r.status,
    elapsedMs: performance.now() - started,
    stdout: r.stdout,
    stderr: r.stderr,
  };
}
function mustPass(args) {
  const r = command(args);
  if (r.status !== 0) throw Error(args.join(' ') + '\n' + r.stdout + '\n' + r.stderr);
  return r;
}
function replaceOnce(source, original, replacement) {
  if (source.split(original).length !== 2) throw Error('fixture anchor mismatch');
  return source.replace(original, replacement);
}
function structural(task, source) {
  if (!task.structure) return true;
  const {start, end, forbidden, maxMatches} = task.structure;
  const a = source.indexOf(start);
  const b = end === null ? source.length : source.indexOf(end, a + start.length);
  if (a < 0 || b <= a) return false;
  const region = source.slice(a, b);
  return [...region.matchAll(new RegExp(forbidden, 'g'))].length <= maxMatches;
}
function checkTask(task) {
  const file = path.join(root, task.file);
  const hidden = path.join(root, project.testFile);
  if (fs.existsSync(hidden)) throw Error('refuse to overwrite preexisting acceptance test');
  const original = fs.readFileSync(file, 'utf8');
  const seeded = replaceOnce(original, task.original, task.seed);
  const repaired = replaceOnce(original, task.original, task.solution);
  fs.mkdirSync(path.dirname(hidden), {recursive: true});
  try {
    fs.writeFileSync(hidden, task.test, {flag: 'wx'});
    fs.writeFileSync(file, seeded);
    const negativeStructure = structural(task, seeded);
    const negative = command(project.acceptanceCommand);
    const expectedNegative = task.kind === 'refactor'
      ? negative.status === 0 && !negativeStructure
      : negative.status !== 0;
    record({
      id: task.id, phase: 'negative', kind: task.kind, status: negative.status,
      structure: negativeStructure, expected: expectedNegative, elapsedMs: negative.elapsedMs,
      // Diagnostic output is evidence for corpus construction only, never an agent prompt.
      diagnostic: (negative.stdout + '\n' + negative.stderr).slice(-1800),
    });
    if (!expectedNegative) throw Error('negative control did not behave as expected: ' + task.id);

    fs.writeFileSync(file, repaired);
    const positiveStructure = structural(task, repaired);
    const positive = command(project.acceptanceCommand);
    record({
      id: task.id, phase: 'positive', kind: task.kind, status: positive.status,
      structure: positiveStructure, expected: positive.status === 0 && positiveStructure,
      elapsedMs: positive.elapsedMs,
      diagnostic: (positive.stdout + '\n' + positive.stderr).slice(-1800),
    });
    if (positive.status !== 0 || !positiveStructure) {
      throw Error('reference positive control failed: ' + task.id + '\n' + positive.stdout + '\n' + positive.stderr);
    }
    // A reference feature/refactor must preserve the upstream test/type-check suite.
    if (task.kind !== 'bugfix') {
      for (const args of project.baselineCommands) {
        const r = mustPass(args);
        record({id: task.id, phase: 'upstream-reference', command: args, status: r.status, elapsedMs: r.elapsedMs});
      }
    }
  } finally {
    fs.writeFileSync(file, original);
    fs.rmSync(hidden, {force: true});
  }
}

if (mustPass(['git', 'rev-parse', 'HEAD']).stdout.trim() !== project.revision) {
  throw Error('upstream revision mismatch');
}
const changed = mustPass(['git', 'diff', '--name-only', 'HEAD', '--', 'src']).stdout.trim();
if (changed) throw Error('upstream source must be pristine');
fs.mkdirSync(path.dirname(resultFile), {recursive: true});
fs.writeFileSync(resultFile, '', {flag: 'wx'});
const files = mustPass(['git', 'ls-files', '-z', 'src']).stdout.split('\0').filter(Boolean)
  .filter(f => name === 'rust' ? f.endsWith('.rs') : f.endsWith('.ts'));
const sourceLines = files.reduce((total, f) => total + fs.readFileSync(path.join(root, f), 'utf8').split('\n').length - 1, 0);
record({phase: 'environment', project: name, revision: project.revision, sourceFiles: files.length, sourceLines, node: process.version});
for (const args of project.baselineCommands) {
  const r = mustPass(args);
  record({phase: 'upstream-baseline', project: name, command: args, status: r.status, elapsedMs: r.elapsedMs});
}
for (const task of corpus.tasks.filter(t => t.project === name)) checkTask(task);
if (mustPass(['git', 'diff', '--name-only', 'HEAD', '--', 'src']).stdout.trim()) {
  throw Error('preflight did not restore original source');
}
record({phase: 'complete', project: name, tasks: corpus.tasks.filter(t => t.project === name).length, gateEvidence: false});
