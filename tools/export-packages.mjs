import {createHash, randomUUID} from 'node:crypto';
import {lstat, mkdir, readFile, realpath, writeFile} from 'node:fs/promises';
import {basename, dirname, isAbsolute, join, relative, resolve, sep} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const root = resolve(fileURLToPath(new URL('../', import.meta.url)));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const studio = ['post.js', 'solar-film.js', 'map-art-kernel.js', 'subject-depth.js',
  'style-channels.js', 'style-paint.js', 'art-directions.js'];
const liteFiles = ['.gitattributes', '.gitignore', 'core.lock.json', 'examples.json',
  'LICENSE', 'NOTICE', 'README.md', 'SKILL.md', 'verify-browser.mjs', 'verify.mjs'];
const packages = {
  intake: 'map-data-import',
  white: 'map-white-model',
  workflow: 'map-production-workflow',
};

function safePath(name) {
  for (const part of name.split('/')) {
    if (!/^(?:[A-Za-z0-9_-][A-Za-z0-9_.-]*|\.gitignore|\.gitattributes)$/.test(part)
        || part.endsWith('.') || /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(part)
        || /^(?:node_modules|runs|__pycache__)$|\.(?:log|pem|key|pyc)$/i.test(part)) {
      throw Error('Unsafe source path: ' + name);
    }
  }
}

async function exists(path) {
  try { await lstat(path); return true; }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}

async function regular(path, directory = false) {
  const entry = await lstat(path);
  if (!(directory ? entry.isDirectory() : entry.isFile())
      || relative(path, await realpath(path)) !== '') {
    throw Error('Expected a regular, unlinked path: ' + path);
  }
  return entry;
}

async function snapshot() {
  const inputs = new Map();
  const outputs = new Map();
  const targets = [];

  async function source(name, expected) {
    safePath(name);
    if (!inputs.has(name)) {
      const path = join(root, name);
      const info = await regular(path);
      const bytes = await readFile(path);
      const executable = (info.mode & 0o111) || bytes.subarray(0, 2).toString() === '#!';
      inputs.set(name, {bytes, sha256: sha(bytes), mode: executable ? 0o755 : 0o644});
    }
    const file = inputs.get(name);
    if (expected !== undefined && file.sha256 !== expected) throw Error('Hash mismatch: ' + name);
    return file;
  }

  function target(repository, partial = false) {
    const group = {repository, mode: partial ? 'overlay' : 'full-package', files: []};
    targets.push(group);
    return group;
  }

  async function add(group, path, from, expected, rewrite) {
    safePath(path);
    const output = group.repository + '/' + path;
    if (outputs.has(output.toLowerCase())) throw Error('Duplicate output: ' + output);
    const input = from ? await source(from, expected) : null;
    const bytes = rewrite ? rewrite(input?.bytes) : input.bytes;
    const record = {path, output, source: from, sourceSha256: input?.sha256 ?? null,
      sha256: sha(bytes), bytes: bytes.length, mode: input?.mode ?? 0o644};
    if (rewrite) record.transform = rewrite.name;
    group.files.push(record);
    outputs.set(output.toLowerCase(), {record, bytes});
  }

  const pkg = JSON.parse((await source('package.json')).bytes);
  await source('tools/export-packages.mjs');
  const lock = await source('modules.lock.json');
  const {schema, modules} = JSON.parse(lock.bytes);
  if (pkg.name !== 'gamemaptool' || !pkg.version || schema !== 'gamemaptool.modules/1') {
    throw Error('Expected the GameMapTool repository and module lock');
  }
  for (const [key, repository] of Object.entries(packages)) {
    const entry = modules[key];
    const path = 'packages/' + repository;
    if (entry?.path !== path || !entry.files || Array.isArray(entry.files)
        || typeof entry.files !== 'object' || !Object.keys(entry.files).length) {
      throw Error('Incomplete module: ' + key);
    }
    const group = target(repository);
    for (const name of Object.keys(entry.files).sort()) {
      await add(group, name, path + '/' + name, entry.files[name]);
    }
  }

  // Studio owns more than this final pass. Never mirror the studio repository.
  const art = target('three-env-art-studio', true);
  const pins = JSON.parse((await source('studio/lock.json')).bytes);
  if (modules.studio?.path !== 'studio' || Object.keys(modules.studio.files).length !== studio.length
      || Object.keys(pins.files).length !== studio.length) throw Error('Unexpected studio lock');
  for (const name of studio) {
    if (!pins.files[name] || pins.files[name] !== modules.studio.files[name]) {
      throw Error('Studio pin mismatch: ' + name);
    }
    await add(art, 'web/src/' + name, 'studio/' + name, pins.files[name]);
  }

  const lite = target('gamemaptool-prompt-lite');
  const prefix = 'packages/prompt-lite/';
  for (const name of ['dispatch.mjs', 'SHA256SUMS.txt']) {
    if (await exists(join(root, prefix, name))) throw Error('Generated file in Lite source: ' + name);
  }
  const core = JSON.parse((await source(prefix + 'core.lock.json')).bytes);
  if (!core.files?.['src/dispatch.mjs']) throw Error('Missing dispatch pin');
  for (const [name, digest] of Object.entries(core.files)) await source(name, digest);
  await add(lite, 'dispatch.mjs', 'src/dispatch.mjs');
  function localDispatch(bytes) {
    const text = bytes.toString('utf8');
    const changed = text.replaceAll('../../src/dispatch.mjs', './dispatch.mjs');
    if (!/['"]\.\/dispatch\.mjs['"]/.test(changed)) throw Error('Missing Lite dispatch reference');
    return Buffer.from(changed);
  }
  for (const name of liteFiles) {
    await add(lite, name, prefix + name, undefined, name.endsWith('.mjs') ? localDispatch : null);
  }
  function checksums() {
    const sorted = [...lite.files].sort((a, b) => a.path.toLowerCase() < b.path.toLowerCase() ? -1 : 1);
    return Buffer.from(sorted.map(file => file.sha256 + '  ' + file.path + '\n').join(''));
  }
  await add(lite, 'SHA256SUMS.txt', null, undefined, checksums);

  const files = Object.fromEntries([...inputs.keys()].sort().map(name => [name, inputs.get(name).sha256]));
  const sourceInfo = {repository: pkg.name, version: pkg.version, modulesLockSha256: lock.sha256,
    sha256: sha(JSON.stringify(files)), files};
  const manifest = {schema: 'gamemaptool.export/1', source: sourceInfo, targets};
  return {manifest, outputs};
}

function inside(base, path) {
  const diff = relative(base, path);
  return !isAbsolute(diff) && diff !== '..' && !diff.startsWith('..' + sep);
}

async function makeDestination(out) {
  const runs = join(root, 'runs');
  const dest = out === undefined ? join(runs, 'export-' + randomUUID()) : resolve(out);
  const parent = dirname(dest);
  if (dest.startsWith('\\\\')) throw Error('Use a local export directory');
  if (inside(root, dest) && !inside(runs, parent)) throw Error('Use runs/ inside GameMapTool');
  if (!basename(dest) || /(^\.|[:<>|?*\x00-\x1f]|[. ]$)/.test(basename(dest))) {
    throw Error('Invalid export directory');
  }
  if (parent === runs && !await exists(runs)) await mkdir(runs, {recursive: true});
  await regular(parent, true);
  // Reject nested checkouts even in runs/. The enclosing GameMapTool checkout is expected.
  for (let p = parent; relative(root, p) !== ''; p = dirname(p)) {
    if (basename(p).toLowerCase() === '.git' || await exists(join(p, '.git'))) {
      throw Error('Refusing to stage inside a downstream repository');
    }
    if (p === dirname(p)) break;
  }
  await mkdir(dest); // EEXIST includes pre-existing empty directories.
  await regular(dest, true);
  return dest;
}

export async function exportPackages(out) {
  const {manifest, outputs} = await snapshot();
  const dest = await makeDestination(out);
  for (const {record, bytes} of outputs.values()) {
    const path = join(dest, record.output);
    await mkdir(dirname(path), {recursive: true});
    await regular(dirname(path), true);
    await writeFile(path, bytes, {flag: 'wx', mode: record.mode});
    if (sha(await readFile(path)) !== record.sha256) throw Error('Failed readback: ' + record.output);
  }
  for (const [name, hash] of Object.entries(manifest.source.files)) {
    if (sha(await readFile(join(root, name))) !== hash) throw Error('Source changed: ' + name);
  }
  // An incomplete directory is retained for inspection. Only a complete export gets a manifest.
  const file = join(dest, 'manifest.json');
  const json = JSON.stringify(manifest, null, 2) + '\n';
  await writeFile(file, json, {flag: 'wx'});
  return {manifest: file, sha256: sha(json), files: outputs.size};
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== '--out' || !args[1] || args[1].startsWith('-'))) {
    throw Error('Usage: node tools/export-packages.mjs [--out <new-directory>]');
  }
  console.log(JSON.stringify(await exportPackages(args[1])));
}
