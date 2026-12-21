// The public Studio runs the same generator modules as the CLI. Limit the
// static bundle to browser code, public docs and registered artwork.
import fs from 'node:fs';
import { buildSync } from 'esbuild';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';
import { stageBuild } from '../sdk/tools/stage-build.mjs';
import { editorBenchmarks } from './editor-benchmarks.mjs';
import { renderGuides } from './render-guides.mjs';
import { studioEntries, quickstarts } from '../sdk/packages/cli/starters.mjs';
import { serve } from '../sdk/packages/preview/automation/session.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const sdk = path.join(root, 'sdk');
export function buildSite(dest = path.join(root, '.cache/site-dist')) {
  return stageBuild(dest, writeSite);
}

async function writeSite(dest) {
  function write(name, data) {
    const file = path.join(dest, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
  }
  function read(name) { return fs.readFileSync(path.join(sdk, name), 'utf8'); }
  function copy(name, target = name) { write(target, fs.readFileSync(path.join(sdk, name))); }

  const entries = await studioEntries();
  const publicFiles = { recursive: true, filter: file => !path.basename(file).startsWith('.') };
  fs.cpSync(path.join(root, 'site'), dest, publicFiles);
  const prompt = fs.readFileSync(path.join(root, 'site/install.txt'), 'utf8').trim();
  const setup = 'npm install -g https://threefold.build/downloads/threefold.tgz\nthreefold setup && threefold doctor';
  const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  for (const page of ['index.html', 'docs.html']) {
    write(page, fs.readFileSync(path.join(root, 'site', page), 'utf8')
      .replace('<!-- editor-benchmarks -->', editorBenchmarks())
      .replace('<!-- install-command -->', () => escape(setup))
      .replace('<!-- install-prompt -->', () => escape(prompt)));
  }
  // Only the published guide sources and agent files belong in the public archive.
  fs.cpSync(path.join(sdk, 'docs'), path.join(dest, 'docs'), publicFiles);
  for (const file of ['AGENTS.md', 'skills/threefold/SKILL.md', 'stdlib/postfx/README.md']) copy(file);
  // Keep the server-side compiler out of the public browser bundle.
  write('docs/roadmap.md', read('docs/roadmap.md').replaceAll(
    '(../packages/compiler/', '(https://github.com/itsthisjustin/threefold/blob/release/packages/compiler/'));
  renderGuides(dest);
  fs.copyFileSync(path.join(dest, 'images/logo.webp'), path.join(dest, 'logo.webp'));
  const base = 'packages/preview/browser/';
  write('studio.html', read(base + 'studio.html').replace('href="/studio"', 'href="/index.html"'));
  for (const script of ['studio.css', 'studio.mjs', 'silverscreen.mjs', 'silverscreen.html', 'app.mjs', 'batch.mjs', 'clips.mjs']) copy(base + script);

  for (const file of ['three.core.js', 'three.module.js']) copy('node_modules/three/build/' + file, 'vendor/' + file);
  copy('node_modules/three/LICENSE', 'vendor/three.LICENSE');
  const imports = {
    three: '/vendor/three.module.js',
    'three/addons/': '/vendor/addons/',
    'threefold/authoring': '/packages/authoring/index.mjs',
  };
  // WeedsJS is a source dependency. Bundle its CPU entry point at the
  // SDK lockfile revision, sharing the same Three.js instance as Studio.
  const weeds = buildSync({
    stdin: {
      contents: "export { createPlantGeometry, createStandGeometry, plantCatalog, getPlantMap, getHedgePlan } from 'weedsjs/geometry';",
      resolveDir: sdk,
    },
    bundle: true, external: ['three'], format: 'esm', platform: 'browser',
    target: 'es2022', minify: true, write: false,
    banner: { js: '/*! WeedsJS © 2026 maxliebscher · https://github.com/maxliebscher/WeedsJS · MIT · /vendor/weedsjs.LICENSE */' },
  }).outputFiles[0].contents;
  const url = 'vendor/weedsjs-' + createHash('sha256').update(weeds).digest('hex').slice(0, 12) + '.js';
  write(url, weeds);
  copy('node_modules/weedsjs/LICENSE', 'vendor/weedsjs.LICENSE');
  imports['weedsjs/geometry'] = '/' + url;
  // Reference the other authors' published builds. Do not mirror their code,
  // presets or texture directories in the site or the SDK repository.
  const integrity = {};
  for (const name of ['@dgreenheck/ez-tree', '@dgreenheck/three-pinata']) {
    const { version, module } = JSON.parse(read('node_modules/' + name + '/package.json'));
    const url = new URL(module, `https://cdn.jsdelivr.net/npm/${name}@${version}/`).href;
    imports[name] = url;
    const file = path.join(sdk, 'node_modules', name, module);
    integrity[url] = 'sha384-' + createHash('sha384').update(fs.readFileSync(file)).digest('base64');
  }
  for (const name of ['controls/OrbitControls', 'geometries/RoundedBoxGeometry',
    'loaders/GLTFLoader', 'utils/BufferGeometryUtils', 'utils/SkeletonUtils', 'exporters/GLTFExporter'])
    copy('node_modules/three/examples/jsm/' + name + '.js', 'vendor/addons/' + name + '.js');
  for (const name of ['index','params','canvas','gltf','probes','stage','rng','thin','functional','audio','rig'])
    copy('packages/authoring/' + name + '.mjs');
  for (const name of ['scene/ao','scene/uv','compiler/ao','compiler/instances','compiler/lighting','compiler/lightgrid'])
    copy('packages/' + name + '.mjs');
  copy('stdlib/flashlight.mjs');
  for (const file of fs.readdirSync(path.join(sdk, 'packages/generators'))) {
    if (file === 'catalog.mjs' || !file.endsWith('.mjs')) continue;
    copy('packages/generators/' + file);
    imports['threefold/generators/' + file.slice(0, -4)] = '/packages/generators/' + file;
  }
  for (const name of ['atlas','heightfield','clearance','picking','arc-length']) {
    const target = 'stdlib/' + name + '.mjs';
    write(target, stripTypeScriptTypes(read('stdlib/' + name + '.ts')));
    imports['threefold/stdlib/' + name] = '/' + target;
  }
  const html = read(base + 'index.html').replace(/<script type="importmap">[^]*?<\/script>/,
    '<script type="importmap">' + JSON.stringify({ imports, integrity }) + '</script>');
  write('preview.html', html);
  const catalog = entries.map(({ file, ...entry }) => {
    const rel = path.relative(sdk, file).split(path.sep).join('/');
    if (entry.id.startsWith('starter.')) {
      copy(rel);
      const files = quickstarts[entry.starter].files || ['lib/showcase.js', 'showcase_' + entry.starter + '.js'];
      for (const name of ['lib/soundtrack.js', ...files])
        if (/\.(js|png|jpe?g)$/i.test(name)) copy(path.posix.join(path.posix.dirname(rel), name));
    }
    return { ...entry, source: '/' + rel };
  });
  // Publish the examples linked by the guides, including local imports.
  for (const example of ['instances.js', 'instance_controls.js', 'instance_pool.js',
    'pines.js', 'freight.js', 'scripts/instances.ts', 'scripts/pool.ts', 'scripts/parcel.ts', 'scripts/wagon.ts'])
    copy('scenes/' + example);
  write('api/studio.json', JSON.stringify({ selected: 'gen.deck', entries: catalog, initial: {} }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dest = await buildSite();
  console.log('Built ' + dest);
  if (process.argv.includes('--serve')) {
    const server = await serve([['/', dest]], undefined, { port: Number(process.env.PORT || 4173) });
    console.log('Preview at http://127.0.0.1:' + server.address().port + '/');
  }
}
