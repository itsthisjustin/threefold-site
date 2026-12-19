// The public Studio runs the same generator modules as the CLI. Limit the
// static bundle to browser code, public docs and registered artwork.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';
import { stageBuild } from './stage-build.mjs';
import { renderGuides } from './render-guides.mjs';
import { studioEntries, quickstarts } from '../packages/cli/starters.mjs';
import { serve } from '../packages/preview/automation/session.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export function buildSite(dest = path.join(root, '.cache/site-dist')) {
  return stageBuild(dest, writeSite);
}

async function writeSite(dest) {
  function write(name, data) {
    const file = path.join(dest, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
  }
  function read(name) { return fs.readFileSync(path.join(root, name), 'utf8'); }
  function copy(name, target = name) { write(target, fs.readFileSync(path.join(root, name))); }

  const entries = await studioEntries();
  fs.cpSync(path.join(root, 'site'), dest, { recursive: true, dereference: true,
    filter: file => !path.basename(file).startsWith('.') });
  renderGuides(dest);
  copy('site/images/logo.webp', 'logo.webp');
  const base = 'packages/preview/browser/';
  write('studio.html', read(base + 'studio.html').replace('href="/studio"', 'href="/index.html"'));
  for (const script of ['studio.css', 'studio.mjs', 'app.mjs', 'batch.mjs', 'clips.mjs']) copy(base + script);

  const imports = {
    three: '/vendor/three.module.js',
    '@dgreenheck/three-pinata': '/vendor/three-pinata.es.js',
    'three/addons/': '/vendor/addons/',
    'threefold/authoring': '/packages/authoring/index.mjs',
  };
  for (const name of ['controls/OrbitControls', 'geometries/RoundedBoxGeometry',
    'loaders/GLTFLoader', 'utils/BufferGeometryUtils', 'utils/SkeletonUtils', 'exporters/GLTFExporter'])
    copy('node_modules/three/examples/jsm/' + name + '.js', 'vendor/addons/' + name + '.js');
  for (const name of ['index','params','canvas','gltf','probes','stage','rng','thin','functional','audio','rig'])
    copy('packages/authoring/' + name + '.mjs');
  for (const name of ['scene/ao','scene/uv','compiler/ao','compiler/lighting','compiler/lightgrid'])
    copy('packages/' + name + '.mjs');
  copy('stdlib/flashlight.mjs');
  copy('node_modules/@dgreenheck/three-pinata/build/three-pinata.es.js', 'vendor/three-pinata.es.js');
  copy('node_modules/@dgreenheck/three-pinata/LICENSE', 'vendor/three-pinata-LICENSE.txt');
  const trees = 'packages/generators/vendor/ez-tree';
  fs.cpSync(path.join(root, trees), path.join(dest, trees), { recursive: true });
  for (const file of fs.readdirSync(path.join(root, 'packages/generators'))) {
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
    '<script type="importmap">' + JSON.stringify({ imports }) + '</script>');
  write('preview.html', html);
  const catalog = entries.map(({ file, ...entry }) => {
    const rel = path.relative(root, file).split(path.sep).join('/');
    if (entry.id.startsWith('starter.')) {
      copy(rel);
      const files = quickstarts[entry.starter].files || ['lib/showcase.js', 'showcase_' + entry.starter + '.js'];
      for (const name of files) if (name.endsWith('.js')) copy('scenes/' + name);
    }
    return { ...entry, source: '/' + rel };
  });
  copy('scenes/lib/soundtrack.js');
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
