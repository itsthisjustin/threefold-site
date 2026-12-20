import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/releases.mjs';

const latest = '/downloads/ThreeFold-Editor-mac.zip';
const feed = '/updates/editor/appcast.xml';
const metadata = '/updates/editor/latest.json';
const stableKey = 'editor/stable.json';

const base = 'https://threefold.build';
const file = 'ThreeFold-Editor-0.1.0-42-arm64.zip';
const zip = '/downloads/' + file;
const bytes = Buffer.from('PK0123456789');
const manifest = {
  file, version: '0.1.0', build: 42, bytes: bytes.length, sha256: 'a'.repeat(64),
  appcast: [
    '<rss><channel><sparkle:bundleIdentifier>com.sofriendly.threefold.editor</sparkle:bundleIdentifier>',
    '<item><sparkle:version>42</sparkle:version><sparkle:shortVersionString>0.1.0</sparkle:shortVersionString>',
    '<enclosure url="' + base + zip + '" length="' + bytes.length + '" sparkle:edSignature="example"/>',
    '</item></channel></rss>',
    '<!-- test signature with trailing newline -->\n',
  ].join('\n'),
};

function client(release = manifest) {
  const etag = 'a7';
  const args = {
    ASSETS: { fetch(request) { return new Response(new URL(request.url).pathname); } },
    EDITOR_RELEASES: {
      async head(key) {
        return key === 'editor/packages/' + file ? { size: bytes.length, etag, httpEtag: '"' + etag + '"' } : null;
      },
      async get(key, options) {
        if (key === stableKey) return release ? { size: 500, json: () => release } : null;
        if (key !== 'editor/packages/' + file || options.onlyIf.etagMatches !== etag) return null;
        const { range } = options;
        return { body: range ? bytes.subarray(range.offset, range.offset + range.length) : bytes };
      },
    },
  };
  return (path, init = {}) => worker.fetch(new Request(base + path, init), args);
}

test('one release points the site, metadata and exact signed feed at one archive', async () => {
  const get = client();
  const redirect = await get(latest);
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.get('Location'), base + zip);
  assert.match(redirect.headers.get('Cache-Control'), /no-store/);
  const xml = await get(feed + '?cache-buster=1');
  assert.match(xml.headers.get('Content-Type'), /rss\+xml/);
  assert.equal(await xml.text(), manifest.appcast);
  assert.equal(await (await get(feed, { method: 'HEAD' })).text(), '');
  const { appcast, ...info } = manifest;
  assert.deepEqual(await (await get(metadata)).json(), { ...info, url: base + zip });
});

test('a ZIP can be resumed, revalidated and inspected without a download', async () => {
  const get = client();
  const whole = await get(zip);
  assert.deepEqual(Buffer.from(await whole.arrayBuffer()), bytes);
  assert.equal(whole.headers.get('Content-Disposition'), 'attachment; filename="' + file + '"');
  assert.match(whole.headers.get('Cache-Control'), /immutable/);
  const head = await get(zip, { method: 'HEAD' });
  assert.equal(await head.text(), '');
  assert.equal(+head.headers.get('Content-Length'), bytes.length);
  const etag = head.headers.get('ETag');
  assert.equal((await get(zip, { headers: { 'If-None-Match': etag } })).status, 304);
  for (const [range, start, end] of [['0-1', 0, 1], ['9-', 9, 11], ['-4', 8, 11], ['10-90', 10, 11]]) {
    const result = await get(zip, { headers: { Range: 'bytes=' + range, 'If-Range': etag } });
    assert.equal(result.status, 206);
    assert.equal(result.headers.get('Content-Range'), 'bytes ' + start + '-' + end + '/12');
    assert.equal(await result.text(), bytes.subarray(start, end + 1).toString());
  }
  const changed = await get(zip, { headers: { Range: 'bytes=0-1', 'If-Range': '"old"' } });
  assert.equal(changed.status, 200);
  for (const spec of ['12-', '1-0', '0-1,3-4', '-0', '-', 'bogus']) {
    assert.equal((await get(zip, { headers: { Range: 'bytes=' + spec } })).status, 416);
  }
});

test('unrelated assets, missing keys, private objects and malformed releases', async () => {
  const get = client();
  for (const path of ['/', '/studio', '/docs.html', '/media/showcase.mp4']) {
    assert.equal(await (await get(path)).text(), path);
  }
  for (const path of ['/downloads/editor/stable.json', '/downloads/%2fetc', '/downloads/' + file + '.txt',
                      '/updates/editor/private.json', zip.replace('42', '41')]) {
    assert.equal((await get(path)).status, 404);
  }
  assert.equal((await get(latest, { method: 'POST' })).status, 405);
  assert.equal((await client(null)(latest)).status, 503);
  for (const bad of [{ build: 9 }, { file: '../secret' }, { appcast: 'broken' }, { sha256: 'x' }, { bytes: 10 }]) {
    assert.equal((await client({ ...manifest, ...bad })(feed)).status, 503);
  }
});

// Keep the CLI on its own download paths, separate from the Sparkle feed.
test('the CLI has a stable npm URL, a pinned artifact and a public checksum', async () => {
  const get = client();
  const info = await (await get('/downloads/threefold.json')).json();
  assert.match(info.version, /^\d+\.\d+\.\d+$/);
  assert.equal(info.file, 'threefold-' + info.version + '.tgz');
  assert.equal(info.url, base + '/downloads/' + info.file);
  assert.match(info.sha256, /^[a-f0-9]{64}$/);
  assert.ok(Number.isSafeInteger(info.bytes) && info.bytes > 0);
  const response = await get('/downloads/threefold.tgz');
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('Location'), info.url);
  assert.match(response.headers.get('Cache-Control'), /no-store/);
  assert.equal((await get('/downloads/threefold.tgz', {method:'POST'})).status, 405);
  assert.equal((await get('/downloads/threefold-0.1.0.tgz/other')).status, 404);
  assert.equal((await get('/downloads/threefold-secret.tgz')).status, 404);
  const payload = new Uint8Array([31,139,8]);
  const bucket = {
    head: async key => {assert.equal(key, 'cli/packages/' + info.file);return {size:3,etag:'one',httpEtag:'"one"'};},
    get: async (key, opts) => {
      assert.equal(key, 'cli/packages/' + info.file);
      assert.equal(opts.onlyIf.etagMatches, 'one');
      return {body:payload};
    },
  };
  const download = await worker.fetch(new Request(info.url), {EDITOR_RELEASES:bucket});
  assert.equal(download.status, 200);
  assert.equal(download.headers.get('Content-Type'), 'application/gzip');
  assert.equal(download.headers.has('Content-Encoding'), false);
  assert.match(download.headers.get('Cache-Control'), /immutable/);
  assert.deepEqual(new Uint8Array(await download.arrayBuffer()), payload);
});
