import {spawnSync} from 'node:child_process';
import {readdirSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {runtime, verify} from './sync.mjs';

// Explicit files avoid platform-specific shell expansion. In particular, Python
// discovery would miss source-import.py and running infill.py directly runs zero tests.
const selected = process.env.MAP_IMPORT_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const python = /[\\/]/.test(selected) ? resolve(selected) : selected;
const env = {...process.env, MAP_IMPORT_PYTHON: python, MAP_IMPORT_NODE: process.execPath,
  PYTHONDONTWRITEBYTECODE: '1', PYTHONUTF8: '1'};
function run(cmd, args, cwd) {
  const {error, status, signal} = spawnSync(cmd, args, {cwd, env, stdio: 'inherit', windowsHide: true});
  if (error) throw error;
  if (status !== 0) throw Error('Map package test failed in ' + cwd + ' (' + (signal || status) + ')');
}

await verify();
for (const pkg of ['map-data-import', 'map-white-model']) {
  const cwd = join(runtime, pkg);
  const tests = join(cwd, 'test');
  const files = readdirSync(tests, {withFileTypes: true}).filter(d => d.isFile()).map(d => d.name).sort();
  const js = files.filter(f => f.endsWith('.test.js'));
  const py = files.filter(f => f.endsWith('.py'));
  if (!js.length || !py.length) throw Error('Missing test group in ' + pkg);
  console.log(pkg, '· Node', js.length, '· Python', py.length);
  run(process.execPath, ['--test', ...js.map(f => join(tests, f))], cwd);
  run(python, ['-B', '-X', 'utf8', '-m', 'unittest', '-v', ...py.map(f => f.slice(0, -3))], tests);
}
