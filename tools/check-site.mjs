// npm run site:check. Check the same static assets that go to the host.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadGLTF } from '../sdk/packages/authoring/index.mjs';
import { normalize } from '../sdk/packages/scene/normalize.mjs';
import { launch, serve } from '../sdk/packages/preview/automation/session.mjs';
import { buildSite } from './build-site.mjs';

const dest = await buildSite();
const out = fileURLToPath(new URL('../artifacts/site-check/', import.meta.url));
fs.mkdirSync(out, { recursive: true });
const issues = [];
const browser = await launch({ webglMetal: process.env.SITE_WEBGL === 'metal' });
const server = await serve([['/', dest]]);
const origin = 'http://127.0.0.1:' + server.address().port;
const catalog = JSON.parse(fs.readFileSync(path.join(dest,'api/studio.json')));
const { imports, integrity } = JSON.parse(fs.readFileSync(path.join(dest,'preview.html'),'utf8')
  .match(/<script type="importmap">([^]*?)<\/script>/)[1]);
for (const file of ['packages/generators/vendor/ez-tree', 'vendor/three-pinata.es.js', 'node_modules',
  '.cache', 'silverscreen', 'scenes/silverscreen.js']) {
  assert(!fs.existsSync(path.join(dest,file)), 'Do not ship copies of upstream generators: ' + file);
}
const local = new Set();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, reducedMotion: 'reduce' });
  for (const name of ['@dgreenheck/ez-tree','@dgreenheck/three-pinata']) {
    const url = imports[name];
    assert(url.startsWith('https://cdn.jsdelivr.net/npm/' + name + '@'));
    assert.match(integrity[url], /^sha384-/);
    // Keep the check runnable offline. CI exercises the exact files installed
    // by npm. SITE_CDN=live also verifies the public endpoints and CORS.
    if (process.env.SITE_CDN !== 'live') {
      const folder = fileURLToPath(new URL('../sdk/node_modules/' + name + '/', import.meta.url));
      const { module } = JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8'));
      await page.route(url, route => route.fulfill({
        path: path.join(folder, module), contentType: 'application/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
      }));
    }
  }
  page.on('pageerror', e => issues.push(e.message));
  page.on('response', r => { if (r.status() >= 400) issues.push(r.status() + ' ' + r.url()); });
  const visit = async route => {
    await page.goto(origin + route);
    await page.evaluate(() => document.fonts.ready);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (wide > 1) issues.push(route + ' overflows by ' + wide + ' pixels at ' + page.viewportSize().width);
  };
  const guides = fs.readdirSync(path.join(dest,'docs'),{recursive:true})
    .filter(file=>file.endsWith('.html')).map(file=>'/docs/'+file.split(path.sep).join('/'));
  assert.ok(guides.includes('/docs/starters.html') && guides.includes('/docs/scripting.html'));
  for (const route of ['/index.html','/docs.html','/manhattan.html','/bellwether.html',...guides]) {
    await visit(route);
    for (const url of await page.locator('a[href]').evaluateAll(as => as.map(a => a.href))) {
      if (!url.startsWith(origin + '/')) continue;
      const { pathname, hash } = new URL(url);
      local.add(pathname);
      if (hash && pathname !== '/studio.html' && (pathname === '/' || pathname.endsWith('.html'))) {
        const html = fs.readFileSync(path.join(dest, pathname === '/' ? 'index.html' : pathname), 'utf8');
        if (!html.includes('id="' + hash.slice(1) + '"')) issues.push('Missing anchor ' + url);
      }
    }
  }
  for (const name of local) if (!fs.existsSync(path.join(dest, name))) issues.push('Missing ' + name);
  await visit('/manhattan.html');
  await page.click('#tower');
  assert.ok(await page.locator('#frame.tower').count());
  await page.check('#previous');
  assert.match(await page.locator('#left img').getAttribute('src'), /previous\.png$/);
  await page.locator('#split').press('End');
  assert.equal(await page.locator('#frame').evaluate(el => el.style.getPropertyValue('--split')), '100%');
  await visit('/bellwether.html');
  const matched = async () => {
    await page.waitForSelector('#frame[aria-busy="false"]');
    const [after, before] = await page.locator('#frame img').evaluateAll(async images => {
      await Promise.all(images.map(img => img.decode()));
      if (images[0].naturalWidth !== 1920 || images[0].naturalHeight !== 1080)
        throw Error('Expected the full HD game capture for ' + images[0].src);
      return images.map(img => img.src.split('/').pop());
    });
    assert.match(before, /-original\.webp$/);
    assert.equal(after, before.replace(/-original\.webp$/, '.webp'));
    return before;
  };
  assert.equal(await matched(), 'willow-bedroom-original.webp');
  await page.screenshot({path:path.join(out,'bellwether.png')});
  assert.equal(await page.locator('#scenes button').count(),21);
  assert.equal(await page.locator('.comparison').count(),1);
  assert.equal(await page.locator('#first, #original, .mode, dialog').count(),0);
  assert.deepEqual(await page.locator('main > :last-child > :last-child a').allTextContents(),
    ['Furnish a building', 'Use it in code ↗']);
  const comparisons = new Set();
  for (const room of await page.locator('#scenes button').all()) {
    await room.click();
    const name = await matched();
    assert.equal(name, new URL(page.url()).hash.slice(1) + '-original.webp');
    assert.equal(await room.getAttribute('aria-pressed'), 'true');
    comparisons.add(name);
  }
  assert.equal(comparisons.size,21);
  await page.click('#next');
  assert.equal(await matched(),'willow-bedroom-original.webp');
  await page.locator('#split').press('End');
  assert.equal(await page.locator('#frame').evaluate(el => el.style.getPropertyValue('--split')), '100%');
  await page.locator('#split').press('Home');
  assert.equal(await page.locator('#frame').evaluate(el => el.style.getPropertyValue('--split')), '0%');
  assert.equal(await matched(),'willow-bedroom-original.webp');
  await page.setViewportSize({ width: 390, height: 844 });
  await visit('/bellwether.html?legacy#ward/first');
  assert.equal(await matched(),'ward-original.webp');
  assert.equal(new URL(page.url()).hash, '#ward');
  await page.screenshot({path:path.join(out,'bellwether-mobile.png')});
  await page.locator('#prev').press('ArrowLeft');
  assert.equal(await matched(),'gallery-original.webp');
  await page.setViewportSize({ width: 1440, height: 960 });
  await visit('/');
  // A link scraper needs one complete still, without the movie or the CSS mask.
  const meta = key => page.locator('head meta[' + (key.startsWith('og:') ? 'property' : 'name') +
    '="' + key + '"]').getAttribute('content');
  const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
  assert.equal(canonical, 'https://threefold.build/');
  assert.equal(await meta('og:url'), canonical);
  assert.equal(await meta('twitter:card'), 'summary_large_image');
  const shareURL = new URL(await meta('og:image'));
  assert.equal(shareURL.origin, new URL(canonical).origin);
  for (const prefix of ['og:', 'twitter:']) {
    assert.equal(await meta(prefix + 'title'), await page.title());
    assert.equal(await meta(prefix + 'description'), await meta('description'));
    assert.equal(await meta(prefix + 'image'), shareURL.href);
    assert.ok(await meta(prefix + 'image:alt'));
  }
  const card = await fetch(origin + shareURL.pathname);
  assert.equal(card.status, 200);
  assert.equal(card.headers.get('content-type'), await meta('og:image:type'));
  const size = [Number(await meta('og:image:width')), Number(await meta('og:image:height'))];
  assert.deepEqual(size, [1200, 630]);
  // All five screens share a silent video. Keep the still without fetching
  // the movie for reduced motion, then check playback and offscreen suspension.
  const movie = page.locator('#hero-video');
  assert.equal(await page.locator('.hero video').count(), 1);
  assert.equal(await page.locator('.hero-demo button, .hero-demo figcaption, .hero video[controls]').count(), 0);
  assert.equal(await movie.getAttribute('src'), null);
  const poster = page.locator('.devices img');
  assert.equal(await poster.count(), 1);
  await poster.evaluate(image => image.decode());
  assert.equal(await movie.evaluate(v => getComputedStyle(v).opacity), '0');
  const movieURL = new URL(await movie.getAttribute('data-src'), origin);
  const probe = await fetch(movieURL, { headers: { Range: 'bytes=0-1' } });
  assert.equal(probe.status, 206);
  assert.equal(probe.headers.get('Content-Type'), 'video/mp4');
  assert.match(probe.headers.get('Content-Range'), /^bytes 0-1\/\d+$/);
  assert.equal((await probe.arrayBuffer()).byteLength, 2);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForFunction(() => document.querySelector('#hero-video').currentTime > .1);
  assert.ok(await movie.evaluate(v => v.muted && v.defaultMuted && v.playsInline && v.loop && !v.paused));
  assert.equal(await movie.evaluate(v => getComputedStyle(v).opacity), '1');
  // These rectangles are inside the visible screens in device-screens.svg.
  // Sample the same instant on every device and compare it with a later one.
  const screens = {
    TV: [120, 80, 1040, 380], Mac: [144, 568, 390, 258], iPad: [680, 555, 300, 202],
    iPhone: [1072, 651, 111, 262], Switch: [655, 805, 270, 150],
  };
  const stills = await poster.evaluate(async (image, { screens, src }) => {
    const share = new Image();
    share.src = src;
    await share.decode();
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const contrast = {};
    // The card places the same 1536px artwork at (153,17), 894px wide.
    for (const [img, left, top, scale] of [[image, 0, 0, 1], [share, 153, 17, 894 / 1536]]) {
      for (const [name, [x, y, w, h]] of Object.entries(screens)) {
        ctx.clearRect(0, 0, 40, 24);
        ctx.drawImage(img, left + x * scale, top + y * scale, w * scale, h * scale, 0, 0, 40, 24);
        const red = ctx.getImageData(0, 0, 40, 24).data.filter((_, i) => i % 4 === 0);
        contrast[img.src + ' ' + name] = Math.max(...red) - Math.min(...red);
      }
    }
    return { size: [share.naturalWidth, share.naturalHeight], contrast };
  }, { screens, src: shareURL.pathname });
  assert.deepEqual(stills.size, size);
  for (const [label, range] of Object.entries(stills.contrast)) assert.ok(range > 32, label + ' is blank');
  const [start, later] = await movie.evaluate(async (v, screens) => {
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const samples = [];
    for (const t of [.12, .52]) {
      await new Promise(resolve => {
        v.addEventListener('seeked', resolve, { once: true });
        v.currentTime = v.duration * t;
      });
      const scale = v.videoWidth / 1536;
      const frame = {};
      for (const [name, bounds] of Object.entries(screens)) {
        ctx.drawImage(v, ...bounds.map(n => n * scale), 0, 0, 20, 12);
        frame[name] = Array.from(ctx.getImageData(0, 0, 20, 12).data).filter((_, i) => i % 4 !== 3);
      }
      samples.push(frame);
    }
    return samples;
  }, screens);
  const difference = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
  for (const [name, pixels] of Object.entries(start)) {
    assert.ok(Math.max(...pixels) - Math.min(...pixels) > 32, name + ' is blank');
    assert.ok(difference(pixels, later[name]) > 2, name + ' is frozen');
    for (const [other, sample] of Object.entries(start)) {
      if (name !== other) assert.ok(difference(pixels, sample) > 10, name + ' duplicates ' + other);
    }
  }
  await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
  await page.waitForFunction(() => document.querySelector('#hero-video').paused);
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForFunction(() => !document.querySelector('#hero-video').paused);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() => document.querySelector('#hero-video').paused);
  assert.equal(await movie.evaluate(v => getComputedStyle(v).opacity), '0');
  await page.screenshot({ path: path.join(out, 'hero.png') });
  const prompt = fs.readFileSync(path.join(dest,'install.txt'), 'utf8').trim();
  assert.match(prompt, /threefold update --global --check --json/);
  assert.match(prompt, /npm install -g https:\/\/threefold\.build\/downloads\/threefold\.tgz/);
  assert.match(prompt, /threefold doctor --json/);
  await page.context().grantPermissions(['clipboard-read','clipboard-write'], { origin });
  for (const route of ['/index.html', '/docs.html#getting-started']) {
    await visit(route);
    assert.equal(await page.locator('#install-prompt').textContent(), prompt);
    assert.equal(await page.locator('.agent-prereq [data-copy-prompt]').count(), 1);
    assert.equal(await page.locator('.agent-prereq a[href="install.txt"]').count(), 0);
    if (route.startsWith('/docs')) {
      assert.ok(await page.locator('#sdk-setup ~ #install-with-agent').isVisible());
      assert.match(await page.locator('#editor-setup ~ p').allInnerTexts().then(p => p.join(' ')), /Help → ThreeFold CLI… → Install CLI/);
      assert.match(await page.locator('#sdk-updates + p').innerText(), /threefold update --check/);
      assert.match(await page.locator('#sdk-updates + p + p').innerText(), /threefold update --global/);
    }
    assert.doesNotMatch(await page.locator('body').textContent(), /git clone|npm link/);
    for (const button of await page.locator('[data-copy-prompt]').all()) {
      await button.click();
      await page.waitForFunction(() => [...document.querySelectorAll('[data-copy-prompt]')].some(b=>b.textContent==='Copied!'));
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), prompt);
    }
  }
  await visit('/index.html');
  assert.equal(await page.locator('#install details, #install summary').count(), 0);
  assert.doesNotMatch(await page.locator('#install').innerText(), /Requires Node\.js|Setup instructions/);
  assert.doesNotMatch(await page.locator('#install').innerText(), /Install from the terminal/i);
  assert.ok(await page.locator('#term-copy').isVisible());
  assert.ok(await page.locator('#install > .terminal-install + .agent-install [data-copy-prompt]').isVisible());
  assert.equal(await page.locator('#install .agent-install').innerText(), 'Install with your coding agent\nCopy agent prompt');
  assert.equal(await page.locator('#install .agent-install').evaluate(el =>
    getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)' && getComputedStyle(el).borderTopWidth === '0px'
    && getComputedStyle(el, '::before').content === 'none'), true);
  assert.match(await page.locator('#term-cmd').innerText(), /threefold setup && threefold doctor/);
  for (const btn of await page.locator('[data-term]').all()) {
    await btn.click();
    assert.ok((await page.locator('#term-cmd').innerText()).length > 5);
  }
  await page.click('#term-copy');
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), await page.locator('#term-cmd').innerText());
  const guideCheck = async (anchor, shot) => {
    await visit(anchor);
    const id = anchor.split('#')[1];
    await page.waitForFunction(id=>{
      const y = document.getElementById(id).getBoundingClientRect().top;
      return y>=document.querySelector('.site-header').getBoundingClientRect().bottom && y<innerHeight/2;
    }, id, {timeout:5000});
    await page.locator('article img').evaluateAll(imgs=>Promise.all(imgs.map(i=>{i.loading='eager';return i.decode();})));
    await page.screenshot({path:path.join(out,shot+'.png')});
  };
  const checkCopies = async (suffix = '') => {
    await guideCheck('/docs/threefold-vs-threert.html#build-a-level-with-repeated-objects', 'comparison' + suffix);
    const examples = await page.locator('.guide-examples img').evaluateAll(images =>
      images.map(img => ({ top: img.offsetTop, width: img.naturalWidth })));
    assert.deepEqual(examples.map(img => img.width), [1280, 1280]);
    assert.equal(examples[0].top === examples[1].top, page.viewportSize().width > 600);
    await guideCheck('/docs/spawning.html#load-and-unload-the-wagon', 'spawning' + suffix);
    await guideCheck('/docs/instancing.html#reuse-pool-slots', 'pools' + suffix);
  };
  await checkCopies();
  await guideCheck('/docs/starters.html#orchard-line','starters');
  assert.equal(await page.locator('.guide-game img').count(), catalog.entries.filter(e=>e.id.startsWith('starter.')).length);
  await guideCheck('/docs/scripting.html#animation-events','script-guide');
  const block = page.locator('#animation-events ~ .code-wrap').first();
  await block.locator('button').click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), await block.locator('pre').innerText());
  await visit('/');
  for (const thumb of await page.locator('.thumb-btn').all()) {
    await thumb.evaluate(el => el.click());
    assert.equal(await page.locator('#gallery-title').innerText(), await thumb.getAttribute('data-title'));
    assert.equal(await page.locator('#gallery-img').getAttribute('src'), await thumb.getAttribute('data-src'));
  }
  await page.locator('#gallery-img').evaluate(img => img.decode());
  await page.locator('#gallery').screenshot({ path: path.join(out,'gallery.png') });
  const links = await page.locator('.generator-card').evaluateAll(cards => cards.map(a => a.getAttribute('href')));
  for (const { id } of catalog.entries.filter(e => e.id.startsWith('gen.')))
    if (!links.some(l => l.includes('item=' + id + '&'))) issues.push('Missing generator link ' + id);
  await page.locator('#generators').screenshot({ path: path.join(out,'generators.png') });
  const ready = async () => {
    try { await page.locator('#viewport[aria-busy="false"]').waitFor({ timeout: 36000 }); }
    catch { throw new Error([...issues, await page.locator('#loading').innerText()].join('\n')); }
    if (await page.locator('#viewport[data-error]').count()) {
      throw new Error((await page.locator('#library').inputValue())+' '+(await page.locator('#loading').innerText()));
    }
    assert.equal(await page.locator('#screen iframe').count(), 1);
    assert.match(await page.locator('#stats').textContent(), /[1-9].*triangles/);
  };
  const download = async id => {
    const [result] = await Promise.all([page.waitForEvent('download'), page.click('#' + id)]);
    const file = path.join(out, result.suggestedFilename());
    await result.saveAs(file);
    return file;
  };
  for (const link of links) {
    const query = new URLSearchParams(new URL(link, origin).hash.slice(1));
    await visit('/' + link);
    await page.waitForFunction(key => document.getElementById('library').value === key, query.get('item'));
    await ready();
    assert.equal(await page.locator('#library').inputValue(), query.get('item'));
    const key = query.get('item');
    if (['gen.tree', 'gen.vehicle', 'gen.fracture', 'gen.weeds'].includes(key)) {
      await page.screenshot({path:path.join(out,key+'.png'), fullPage:true});
      const downloadPath = await download('model');
      const model = fs.readFileSync(downloadPath);
      assert.equal(model.subarray(0,4).toString(), 'glTF');
      const gltf = JSON.parse(model.subarray(20,20+model.readUInt32LE(12)).toString());
      assert(!gltf.nodes.some(node => node.name?.startsWith('stage')), 'Keep preview lighting and ground out of exports');
      if (key !== 'gen.vehicle') {
        const repo = key === 'gen.tree' ? 'ez-tree' : 'three-pinata';
        const source = key === 'gen.weeds' ? 'https://github.com/maxliebscher/WeedsJS' : 'https://github.com/dgreenheck/' + repo;
        const author = key === 'gen.weeds' ? 'maxliebscher' : 'Daniel Greenheck';
        assert((await page.locator('#credit a').first().innerText()).includes(author));
        assert.equal(await page.locator('#credit a').first().getAttribute('href'), source);
        const license = await page.locator('#credit a').last().getAttribute('href');
        const notices = fs.readFileSync(new URL('../sdk/THIRD_PARTY_NOTICES.md', import.meta.url), 'utf8');
        assert(license.startsWith(source + '/blob/') && license.endsWith('/LICENSE'));
        assert(notices.includes('[MIT](' + license + ')'), 'Studio must link the license of the pinned package');
        assert(gltf.nodes.some(node => node.extras?.credit?.includes(author)));
      }
      if (key === 'gen.vehicle') {
        assert(await page.locator('#credit').isHidden());
        await page.selectOption('#param-condition','wrecked');
        await ready();
        assert.match(await page.locator('#credit a').first().innerText(), /Three Piñata by Daniel Greenheck/);
        await page.click('#undo');
        await ready();
      }
      if (key === 'gen.weeds') {
        const pbr = gltf.materials.find(m => m.doubleSided && m.normalTexture && m.pbrMetallicRoughness?.baseColorTexture);
        assert(pbr?.pbrMetallicRoughness.metallicRoughnessTexture);
        // Import what Studio actually wrote. Tangent-free GLBs need the
        // normal map's signed Y scale preserved on their way to Defold.
        const imported = await loadGLTF(pathToFileURL(downloadPath));
        const ir = normalize(imported.scene, {id:'studio_plants'});
        assert.deepEqual(ir.diagnostics, []);
        assert(Object.values(ir.materials).some(m => m.normal_strength === pbr.normalTexture.scale));
        assert(gltf.images.length >= 3 && gltf.images.every(image => image.bufferView !== undefined));
        assert(gltf.meshes.every(m => m.primitives.every(p => 'TEXCOORD_0' in p.attributes && 'COLOR_0' in p.attributes)));
        assert(await page.locator('#param-species option').count() >= 177);
        await page.selectOption('#param-species', 'yellowIris');
        await ready();
        await page.selectOption('#view', 'detail');
        assert(fs.statSync(await download('png')).size > 10000);
        await page.reload();
        await ready();
        assert.equal(await page.locator('#param-species').inputValue(), 'yellowIris');
        await page.selectOption('#param-species', 'wildflowers');
        await ready();
      }
      if (key === 'gen.tree') {
        assert(gltf.images.length >= 3);
        assert(gltf.materials.some(mat => mat.alphaMode === 'MASK' && mat.doubleSided));
      }
      if (key === 'gen.fracture') {
        assert.equal(gltf.animations[0].name, 'impact');
        assert(gltf.animations[0].channels.length >= 8);
        await page.click('#replay');
        await page.waitForFunction(async () => {
          const api = document.querySelector('#screen iframe').contentWindow.threefold;
          const { animations } = await api.run({ cmd:'state' });
          return animations.impact?.time > 0;
        }, null, { timeout: 10000 });
        const before = page.url();
        const box = await page.locator('#screen iframe').boundingBox();
        const x = box.x + box.width / 2, y = box.y + box.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 20, y + 15, { steps: 4 });
        await page.mouse.up();
        assert.equal(page.url(), before, 'orbiting should not change the fracture recipe');
        await page.mouse.click(x - box.width * 0.1, y - box.height * 0.1);
        await page.waitForFunction(previous => location.href !== previous, before, { timeout: 5000 });
        await ready();
        const plan = JSON.parse(fs.readFileSync(await download('plan')));
        assert(plan.impactX < 0 && plan.impactY > 0);
        await page.click('#undo');
        await ready();
        assert.equal(page.url(), before);
      }
    }
    console.log(query.get('item'), await page.textContent('#stats'));
    const params = JSON.parse(new URLSearchParams(new URL(page.url()).hash.slice(1)).get('params'));
    for (const [key, val] of Object.entries(JSON.parse(query.get('params')))) assert.equal(params[key], val);
  }
  // Exercise the shader integration without fetching artist assets in CI.
  const upstream = 'https://gokayfem.github.io/silverscreen/';
  if (process.env.SITE_CDN !== 'live') {
    const headers = { 'Access-Control-Allow-Origin': '*' };
    await page.route(upstream + 'src/films.json', route => route.fulfill({
      json: [{ id:'frost', title:'Test scene' }], headers,
    }));
    await page.route(upstream + 'build/engine.js', route => route.fulfill({
      headers, contentType: 'application/javascript',
      body: `export function engine(canvas) {
        return { load(scene) { if (scene.id !== 'frost') throw Error('wrong film'); },
          draw(time,w,h) { canvas.width=w; canvas.height=h; canvas.getContext('2d').fillRect(0,0,w,h); } };
      }`,
    }));
  }
  await visit('/studio.html?silverscreen=frost&t=8');
  await page.locator('#still:enabled').waitFor({timeout:60000});
  assert.equal(await page.locator('#screen iframe').getAttribute('sandbox'), 'allow-scripts');
  assert.equal(await page.locator('#credit a').first().getAttribute('href'), 'https://github.com/gokayfem/silverscreen');
  assert.equal(await page.locator('#shots button[aria-pressed=true]').innerText(), 'Shot 2');
  await page.locator('#shots button').nth(2).click();
  assert.equal(new URL(page.url()).searchParams.get('t'), '14');
  await page.locator('#defold').click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()),
    'bin/threefold render scenes/silverscreen.js --set film=frost --set time=14 --set live=false --views shot');
  await page.selectOption('#output', 'play');
  await page.locator('#defold').click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()),
    'bin/threefold play scenes/silverscreen.js --set film=frost --set time=14 --set pier=true');
  assert.equal(new URL(await page.locator('#original').getAttribute('href')).searchParams.get('t'), '14');
  await page.screenshot({ path: path.join(out, 'silverscreen.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.screenshot({ path: path.join(out, 'silverscreen-mobile.png'), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 960 });
  if (process.env.SITE_CDN !== 'live') {
    const png = fs.readFileSync(await download('still'));
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1920,1080]);
  }
  await visit('/studio.html');
  await page.waitForFunction(key => document.getElementById('library').value === key, catalog.selected);
  await ready();
  await page.click('#pin');
  const initial = await page.locator('#command').innerText();
  // Interrupt a preview without changing the recipe. The displayed scene
  // may still be the last one, so stale exports must stay disabled.
  await page.route('**/preview.html?*', route=>route.fulfill({
    contentType:'text/html', body:'<script>window.threefold_error="Preview interrupted"</script>',
  }),{times:1});
  await page.click('#roll');
  await page.locator('#viewport[data-error]').waitFor({timeout:8000});
  const interrupted = await page.locator('#command').innerText();
  for (const id of ['model','pin','png','sheet','plan']) assert.ok(await page.isDisabled('#'+id));
  await page.click('#loading button'); await ready();
  assert.equal(await page.locator('#command').innerText(), interrupted);
  assert.notEqual(await page.locator('#command').innerText(), initial);
  await page.click('#undo'); await ready();
  assert.equal(await page.locator('#command').innerText(), initial);
  await page.click('#mix'); await ready();
  await page.click('#pin');
  await page.screenshot({ path: path.join(out, 'studio.png'), fullPage: true });
  const file = await download('recipe');
  const settings = await page.locator('#command').innerText();
  await page.click('#reset'); await ready();
  await page.setInputFiles('#file', file);
  // The old preview stays ready until Studio finishes reading the file.
  await page.waitForFunction(() => document.getElementById('file').files.length === 0);
  await ready();
  assert.equal(await page.locator('#command').innerText(), settings);
  assert.equal(fs.readFileSync(await download('model')).subarray(0,4).toString(), 'glTF');
  assert.equal(fs.readFileSync(await download('png')).subarray(1,4).toString(), 'PNG');
  await page.selectOption('#library', 'gen.interior');
  await ready();
  assert.equal(await page.locator('#assignments select').count(),4);
  await page.locator('#assignments select').first().selectOption('kitchen');
  await ready();
  const plan = JSON.parse(fs.readFileSync(await download('plan'),'utf8'));
  assert.equal(plan.levels[0].rooms[0].kind,'kitchen');
  assert.match(await page.textContent('#command'), /threefold render gen.interior/);
  await page.selectOption('#library', 'gen.sprites');
  await ready();
  const atlas = fs.readFileSync(await download('sheet'));
  assert.equal(atlas.subarray(1,4).toString(), 'PNG');
  assert.deepEqual([atlas.readUInt32BE(16), atlas.readUInt32BE(20)], [1920, 1280]);
  for (const { id } of catalog.entries.filter(e => e.id.startsWith('starter.'))) {
    await page.selectOption('#library', id);
    await ready();
    console.log(id, await page.textContent('#stats'));
    await page.screenshot({ path: path.join(out,id + '.png'), fullPage: true });
    if (id === 'starter.railway') {
      const result = await page.locator('#screen iframe').evaluate(async iframe => {
        const {studio,threefold} = iframe.contentWindow;
        const position = async () => (await threefold.run({cmd:'state'})).objects.apple0.position;
        const before = await position();
        const response = await threefold.run({cmd:'animation',clip:'unload',time:2.4});
        return { before, after:await position(), response, calls:studio.stats().calls };
      });
      assert.ok(result.response.ok);
      assert.ok(result.before[1] - result.after[1] > .6, 'The wagon clip should move the first apple down into the tray.');
      assert.ok(result.calls < 1200, 'The animated wagon must not prevent batching the valley.');
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  for(const guide of guides) await visit(guide);
  await checkCopies('-mobile');
  await guideCheck('/docs/starters.html#orchard-line','starters-mobile');
  await guideCheck('/docs/scripting.html#animation-events','script-guide-mobile');
  for (const name of ['index','docs','studio']) {
    await visit('/' + name + '.html');
    if (name === 'studio') await ready();
    await page.screenshot({ path: path.join(out,name + '-mobile.png'), fullPage: name === 'studio' });
  }
  for (const width of [320, 390, 900, 1081, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await visit('/#editor');
    assert.equal(await page.locator('.editor-nav').getAttribute('href'), '#editor');
    const download = page.locator('#editor a[download]');
    assert.equal(await download.getAttribute('href'), 'https://threefold.build/downloads/ThreeFold-Editor-mac.zip');
    assert.ok(await download.isVisible());
    await page.locator('#editor .editor-preview img').evaluate(img => img.decode());
    await page.locator('#editor .sec-head summary').click();
    assert.ok(await page.locator('#editor .sec-head details[open] a').first().isVisible());
    assert.match(await page.locator('#editor .sec-head details').innerText(), /Help → Game Tools…/);
    assert.doesNotMatch(await page.locator('#editor').innerText(), /Install Defold for builds/i);
    assert.equal(await page.locator('#editor .sec-head summary').innerText(), 'Installation');
    assert.equal(await page.locator('#editor .sec-head details p').count(), 1);
    assert.equal(await page.locator('#editor a[href$="#editor-setup"]').count(), 0);
    assert.ok(await page.evaluate(() => document.querySelector('.nav-inner').scrollWidth <= innerWidth + 1));
    await page.locator('#editor .sec-head summary').click();
    const stats = page.locator('#editor .bench');
    assert.deepEqual(await stats.locator('.bench-delta').allTextContents(), ['−97%', '−78%', '−77%']);
    assert.match(await stats.innerText(), /398\.9 MiB/);
    assert.match(await stats.innerText(), /Cozy Railways · 5,207 files/);
    assert.doesNotMatch(await stats.innerText(), /Last Stop|Build times|methodology/i);
    assert.equal(await stats.locator('button,input,details').count(), 0);
    assert.ok(await stats.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    if (width === 1440 || width === 390) {
      await page.locator('#editor').screenshot({path:path.join(out, 'editor-' + width + '.png')});
    }
  }
  assert.deepEqual(issues, []);
  console.log('Checked ' + guides.length + ' guide pages at desktop and phone sizes.');
  console.log('Checked ' + local.size + ' local link destinations and ' + catalog.entries.length + ' Studio items.');
} finally {
  await browser.close();
  server.close();
}
