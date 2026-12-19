import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => fs.readFileSync(file, 'utf8');
const site = path.join(root, 'site');

test('workbench copies the actual room quickstart files and tour', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'threefold-workbench-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const init = spawnSync(path.join(root, 'bin/threefold'), ['init', dir, '--quickstart', 'room'], { encoding: 'utf8' });
  assert.equal(init.status, 0, init.stderr);
  const examples = vm.runInNewContext(read(path.join(site, 'app.js')) + '\nCODE_EXAMPLES', {
    document: { addEventListener() {} },
  });
  const scene = read(path.join(dir, 'scenes/main.js')).trimEnd();
  assert.equal(examples.world.lines.join('\n'), scene);
  assert.equal(examples.script.lines.join('\n'), read(path.join(dir, 'scripts/lamp.ts')).trimEnd());
  assert.equal(examples.tour.lines.join('\n'), scene.slice(scene.indexOf('export const tours')));
});

test('website links resolve inside the published site, including guide and section links', () => {
  for (const name of ['index.html', 'docs.html', 'llms.txt']) {
    const content = read(path.join(site, name));
    const links = name.endsWith('.html') ? /(?:href|src|data-video)="([^"]+)"/g : /\]\(([^)]+)\)/g;
    for (const [, href] of content.matchAll(links)) {
      const url = new URL(href, 'https://example.org/' + name);
      if (url.origin !== 'https://example.org') continue;
      const target = path.join(site, url.pathname);
      assert.ok(fs.statSync(target).isFile(), href);
      if (url.hash) assert.ok(read(target).includes('id="' + url.hash.slice(1) + '"'), href);
    }
  }
});
