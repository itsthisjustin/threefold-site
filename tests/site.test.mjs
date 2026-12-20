import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { buildSite } from '../tools/build-site.mjs';
import { parseParameters } from '../sdk/packages/authoring/params.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => fs.readFileSync(file, 'utf8');
const site = path.join(root, 'site');

test('workbench copies the actual room quickstart files and tour', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'threefold-workbench-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const init = spawnSync(path.join(root, 'sdk/bin/threefold'), ['init', dir, '--quickstart', 'room'], { encoding: 'utf8' });
  assert.equal(init.status, 0, init.stderr);
  const examples = vm.runInNewContext(read(path.join(site, 'app.js')) + '\nCODE_EXAMPLES', {
    document: { addEventListener() {} },
  });
  const scene = read(path.join(dir, 'scenes/main.js')).trimEnd();
  assert.equal(examples.world.lines.join('\n'), scene);
  assert.equal(examples.script.lines.join('\n'), read(path.join(dir, 'scripts/lamp.ts')).trimEnd());
  assert.equal(examples.tour.lines.join('\n'), scene.slice(scene.indexOf('export const tours')));
});

test('website links resolve inside the published site, including guide and section links', async t => {
  const site = fs.mkdtempSync(path.join(os.tmpdir(), 'threefold-site-'));
  t.after(() => fs.rmSync(site, { recursive: true, force: true }));
  await buildSite(site);
  const catalog = JSON.parse(read(path.join(site, 'api/studio.json')));
  const publicTools = new Set();
  const guides = fs.readdirSync(path.join(site, 'docs'), { recursive: true })
    .filter(file => file.endsWith('.md')).map(file => 'docs/' + file.split(path.sep).join('/'));
  const pages = guides.map(src => src.replace(/\.md$/,'.html'));
  for (const name of ['index.html', 'docs.html', 'llms.txt', 'AGENTS.md', ...guides, ...pages]) {
    const source = read(path.join(site, name));
    if (pages.includes(name)) {
      const ids = [...source.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]);
      assert.equal(new Set(ids).size, ids.length, 'Duplicate anchor in '+name);
      assert.ok(source.includes('href="'+path.basename(name,'.html')+'.md"'), name+' needs its Markdown source');
      assert.match(source, /<main class="docs-shell guide">/);
      assert.match(source, /<h1 id=/);
    }
    const content = name.endsWith('.html') ? source : source.replace(/```[^]*?```/g, '');
    const links = name.endsWith('.html') ? /(?:href|src|data-video)="([^"]+)"/g : /\]\(([^)]+)\)/g;
    for (const [, href] of content.matchAll(links)) {
      const url = new URL(href.replaceAll('&amp;', '&'), 'https://example.org/' + name);
      if (url.origin !== 'https://example.org') continue;
      const target = path.join(site, url.pathname);
      assert.ok(fs.statSync(target, { throwIfNoEntry: false })?.isFile(), name + ' links to ' + href);
      if (url.pathname === '/studio.html' && url.hash) {
        const query = new URLSearchParams(url.hash.slice(1));
        const entry = catalog.entries.find(e => e.id === query.get('item'));
        assert.ok(entry && fs.existsSync(path.join(site, entry.source)), href);
        parseParameters(entry.schema, JSON.parse(query.get('params')));
        publicTools.add(entry.id);
      } else if (url.hash && target.endsWith('.md')) {
        const anchors = [...read(target).matchAll(/^#+ (.+)$/gm)].map(m =>
          m[1].toLowerCase().replace(/[^a-z0-9 -]/g, '').replaceAll(' ', '-'));
        assert.ok(anchors.includes(url.hash.slice(1)), href);
      } else if (url.hash) assert.ok(read(target).includes('id="' + url.hash.slice(1) + '"'), href);
    }
  }
  assert.deepEqual(publicTools, new Set(catalog.entries.map(e => e.id)));
  for (const file of ['docs/media/bellwether.gif', 'docs/media/showcase.gif', 'vendor/three.LICENSE', 'vendor/weedsjs.LICENSE', 'AGENTS.md',
    'skills/threefold/SKILL.md', 'stdlib/postfx/README.md']) assert.ok(fs.statSync(path.join(site, file)).isFile());
  for (const file of ['sdk', '.git', 'node_modules', 'tools', 'packages/preview/browser/server.mjs'])
    assert.ok(!fs.existsSync(path.join(site, file)), file);
  assert.ok(!read(path.join(site, 'api/studio.json')).includes(root));
  const agent = read(path.join(site, 'llms.txt'));
  const portal = read(path.join(site, 'docs.html'));
  assert.ok(agent.includes('(docs/threefold-vs-threert.md)'));
  assert.ok(portal.includes('href="docs/threefold-vs-threert.html"'));
  for (const name of ['spawnObject', 'cloneObject', 'reparentObject', 'destroyObject', 'onDestroy',
    'acquireInstance', 'updateInstance', 'releaseInstance', 'toneMapping', 'autoInstance']) {
    assert.ok(agent.includes(name), 'Missing from llms.txt: ' + name);
  }
  for (const file of ['freight.js', 'instance_pool.js', 'pines.js', 'scripts/parcel.ts', 'scripts/wagon.ts', 'scripts/pool.ts']) {
    assert.equal(read(path.join(site, 'scenes', file)), read(path.join(root, 'sdk/scenes', file)));
  }
});

test('the site lists every declared scene callback and runtime function exactly once', () => {
  const code = ['runtime','presentation'].map(name => read(path.join(root,'sdk/packages/scripts/types',name+'.d.ts'))).join('\n');
  const iface = code.match(/export interface Script<[^\n]+?\{([\s\S]*?)\n  \}/)[1];
  const hooks = [...iface.matchAll(/^    (\w+)\?\(self:/gm)].map(m => m[1]);
  const api = [...code.matchAll(/^  export function (\w+)/gm)].map(m => m[1]);
  const table = read(path.join(site,'docs.html')).match(/id="runtime-api">([\s\S]*?)<\/table>/)[1];
  const names = [...table.matchAll(/<code>(\w+)<\/code>/g)].map(m => m[1]);
  assert.ok(hooks.includes('onWindow') && api.includes('setCamera'));
  assert.deepEqual(names.sort(), [...hooks,...api].sort());
});
