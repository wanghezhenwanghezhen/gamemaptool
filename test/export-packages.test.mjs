import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {access, copyFile, mkdir, mkdtemp, readFile, readdir, realpath, writeFile} from 'node:fs/promises';
import {dirname, join, relative} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const sha = x => createHash('sha256').update(x).digest('hex');
const text = path => readFile(path, 'utf8');
const json = async path => JSON.parse(await text(path));
const lite = 'packages/prompt-lite/';
const tool = 'tools/export-packages.mjs';

// Test a miniature repository under this checkout's ignored runs/ directory.
async function fixture() {
  const runs = fileURLToPath(new URL('../runs/', import.meta.url));
  await mkdir(runs, {recursive: true});
  assert.equal(relative(runs, await realpath(runs)), '');
  const dir = await mkdtemp(join(runs, 'export-test-'));
  async function put(name, data) {
    await mkdir(dirname(join(dir, name)), {recursive: true});
    await writeFile(join(dir, name), typeof data === 'string' ? data : JSON.stringify(data));
  }
  await mkdir(join(dir, 'tools'));
  await copyFile(new URL('../' + tool, import.meta.url), join(dir, tool));
  const {exportPackages} = await import(pathToFileURL(join(dir, tool)));
  await put('package.json', {name: 'gamemaptool', version: '1.0.0'});
  const modules = {};
  for (const [key, name] of Object.entries({intake:'map-data-import', white:'map-white-model',
    workflow:'map-production-workflow'})) {
    const path = 'packages/' + name;
    await put(path + '/src/a.js', name);
    modules[key] = {path, files: {'src/a.js': sha(name)}};
  }
  await put('packages/map-data-import/local.txt', 'out of scope');
  modules.studio = {path: 'studio', files: {}};
  for (const name of ['post.js','solar-film.js','map-art-kernel.js','subject-depth.js',
    'style-channels.js','style-paint.js','art-directions.js']) {
    await put('studio/' + name, name);
    modules.studio.files[name] = sha(name);
  }
  await put('studio/README.md', 'host notes');
  await put('studio/lock.json', {files: modules.studio.files});
  const lock = {schema:'gamemaptool.modules/1', modules};
  await put('modules.lock.json', lock);
  await put('src/dispatch.mjs', 'export const dispatch = 1;\n');
  await put(lite + 'core.lock.json', {files:{'src/dispatch.mjs':sha('export const dispatch = 1;\n')}});
  await put(lite + 'verify.mjs', "import '../../src/dispatch.mjs';\n");
  await put(lite + 'verify-browser.mjs', 'new URL("../../src/dispatch.mjs", import.meta.url);\n');
  for (const name of ['.gitattributes','.gitignore','README.md','SKILL.md','NOTICE','LICENSE','examples.json']) {
    await put(lite + name, name);
  }
  return {dir, put, lock, exportPackages};
}

test('one-way snapshots pin inputs, transform Lite and scope Studio to seven files', async () => {
  const {dir, exportPackages} = await fixture();
  const first = await exportPackages();
  const out = dirname(first.manifest);
  assert.equal(dirname(out), join(dir, 'runs'));
  assert.equal(sha(await readFile(first.manifest)), first.sha256);
  const {source, targets} = await json(first.manifest);
  assert.equal(source.modulesLockSha256, sha(await readFile(join(dir, 'modules.lock.json'))));
  assert.equal(source.sha256, sha(JSON.stringify(source.files)));
  assert.equal(targets.length, 5);
  assert.equal(targets.filter(t => t.mode === 'full-package').length, 4);
  const overlay = targets.find(t => t.mode === 'overlay');
  assert.equal(overlay.repository, 'three-env-art-studio');
  assert.equal(overlay.files.length, 7);
  assert.ok(overlay.files.every(f => /^web\/src\/[a-z-]+\.js$/.test(f.path)));
  for (const target of targets) {
    for (const file of target.files) {
      assert.equal(file.output, target.repository + '/' + file.path);
      assert.equal(sha(await readFile(join(out, file.output))), file.sha256);
      if (file.source) assert.equal(file.sourceSha256, sha(await readFile(join(dir, file.source))));
    }
  }
  await assert.rejects(access(join(out, 'map-data-import/local.txt')), {code:'ENOENT'});
  const adapter = join(out, 'gamemaptool-prompt-lite');
  assert.equal(await text(join(adapter,'dispatch.mjs')), await text(join(dir,'src/dispatch.mjs')));
  for (const file of ['verify.mjs', 'verify-browser.mjs']) {
    const initial = await text(join(dir, lite, file));
    assert.ok(initial.includes('../../src/dispatch.mjs'));
    assert.equal(await text(join(adapter, file)), initial.replaceAll('../../src/dispatch.mjs', './dispatch.mjs'));
  }
  const lines = (await text(join(adapter, 'SHA256SUMS.txt'))).trimEnd().split('\n');
  assert.equal(lines.length, 11);
  for (const line of lines) {
    const [hash, name] = line.split('  ');
    assert.equal(hash, sha(await readFile(join(adapter, name))));
  }
  const next = await exportPackages();
  assert.notEqual(next.manifest, first.manifest);
  assert.equal(next.sha256, first.sha256);
});

test('new destinations only, including concurrent requests', async () => {
  const {dir, exportPackages} = await fixture();
  await assert.rejects(exportPackages(join(dir, 'packages', 'new')), /Use runs/);
  const out = join(dir, 'runs', 'explicit');
  const answers = await Promise.allSettled([exportPackages(out), exportPackages(out)]);
  assert.equal(answers.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(answers.find(r => r.status === 'rejected').reason.code, 'EEXIST');
  const initial = await text(join(out,'manifest.json'));
  await assert.rejects(exportPackages(out), {code:'EEXIST'});
  assert.equal(await text(join(out,'manifest.json')), initial);
});

test('bad pins, traversal, unapproved Studio files and duplicate Lite code fail before writing', async () => {
  const {dir, put, lock, exportPackages} = await fixture();
  const original = structuredClone(lock);
  lock.modules.intake.files['src/a.js'] = sha('wrong');
  await put('modules.lock.json', lock);
  await assert.rejects(exportPackages(), /Hash mismatch/);
  lock.modules.intake.files = {'../a.js': sha('wrong')};
  await put('modules.lock.json', lock);
  await assert.rejects(exportPackages(), /Unsafe source path/);
  lock.modules.intake = original.modules.intake;
  lock.modules.studio.files['other.js'] = sha('other');
  await put('modules.lock.json', lock);
  await assert.rejects(exportPackages(), /studio lock/);
  await put('modules.lock.json', original);
  await put('src/dispatch.mjs', 'stale');
  await assert.rejects(exportPackages(), /Hash mismatch/);
  await put(lite + 'dispatch.mjs', 'duplicate');
  await assert.rejects(exportPackages(), /Generated file/);
  assert.equal((await readdir(dir)).includes('runs'), false);
});
