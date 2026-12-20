// Release data is separate from the static site. One stable object switches
// Sparkle and the website to the same immutable, previously verified ZIP.
import { activeCLI, publishCLI } from './cli-release.mjs';
const cliArchive = /^threefold-\d+\.\d+\.\d+\.tgz$/;
const latest = '/downloads/ThreeFold-Editor-mac.zip';
const feed = '/updates/editor/appcast.xml';
const metadata = '/updates/editor/latest.json';
const stableKey = 'editor/stable.json';
const basename = /^ThreeFold-Editor-(\d+\.\d+\.\d+)-([1-9]\d*)-arm64\.zip$/;
const site = 'https://threefold.build';
const noCache = { 'Cache-Control': 'no-store, no-transform', 'X-Content-Type-Options': 'nosniff' };

function validateRelease(release) {
  const { file, version, build, sha256, bytes, appcast } = release;
  const match = basename.exec(file);
  if (!match || match[1] !== version || !Number.isSafeInteger(build) || String(build) !== match[2] ||
      !Number.isSafeInteger(bytes) || bytes < 1 || !/^[a-f0-9]{64}$/.test(sha256) ||
      typeof appcast !== 'string' || !appcast.includes('url="' + site + '/downloads/' + file + '"') ||
      !appcast.includes('length="' + bytes + '"') || !appcast.includes('sparkle:edSignature="') ||
      !appcast.includes('<sparkle:bundleIdentifier>com.sofriendly.threefold.editor</sparkle:bundleIdentifier>') ||
      !appcast.includes('<sparkle:version>' + build + '</sparkle:version>') ||
      !appcast.includes('<sparkle:shortVersionString>' + version + '</sparkle:shortVersionString>')) {
    throw new Error('Invalid editor release descriptor');
  }
  return { file, version, build, sha256, bytes, appcast };
}

function fail(status, extra = {}) {
  return new Response(null, { status, headers: { ...noCache, ...extra } });
}

function byteRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start >= size || end < start) return null;
  return { offset: start, length: end - start + 1 };
}

async function archive(request, bucket, file) {
  // Only the public release namespace is reachable. Never forward an arbitrary R2 key.
  const sdk = cliArchive.test(file);
  if (!sdk && !basename.test(file)) return fail(404);
  const key = (sdk ? 'cli/packages/' : 'editor/packages/') + file;
  const info = await bucket.head(key);
  if (!info) return fail(404);
  const headers = {
    'Content-Type': sdk ? 'application/gzip' : 'application/zip',
    'Content-Disposition': 'attachment; filename="' + file + '"',
    'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': 'bytes',
    'Content-Length': String(info.size),
    'Cache-Control': 'public, max-age=31536000, immutable, no-transform',
    ETag: info.httpEtag,
  };
  if (request.headers.get('If-None-Match') === info.httpEtag) {
    delete headers['Content-Length'];
    return new Response(null, { status: 304, headers });
  }
  if (request.method === 'HEAD') return new Response(null, { headers });
  let range;
  const header = request.headers.get('Range');
  const validator = request.headers.get('If-Range');
  if (header && (!validator || validator === info.httpEtag)) {
    range = byteRange(header, info.size);
    if (!range) return fail(416, { 'Content-Range': 'bytes */' + info.size });
    headers['Content-Range'] = 'bytes ' + range.offset + '-' + (range.offset + range.length - 1) + '/' + info.size;
    headers['Content-Length'] = String(range.length);
  }
  const object = await bucket.get(key, { range, onlyIf: { etagMatches: info.etag } });
  if (!object?.body) return fail(503, { 'Retry-After': '60' });
  return new Response(object.body, { status: range ? 206 : 200, headers });
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/updates/cli/publish') {
      try { return await publishCLI(request, env.EDITOR_RELEASES); }
      catch { return fail(503, { 'Retry-After':'60' }); }
    }
    if (!pathname.startsWith('/downloads/') && !pathname.startsWith('/updates/editor/')) {
      return env.ASSETS.fetch(request);
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return fail(405, { Allow: 'GET, HEAD' });
    const bucket = env.EDITOR_RELEASES;
    try {
      if (pathname === '/downloads/threefold.tgz') {
        const cli = await activeCLI(bucket);
        return new Response(null, { status: 302, headers: { ...noCache, Location: site + '/downloads/' + cli.file } });
      }
      if (pathname === '/downloads/threefold.json') {
        const cli = await activeCLI(bucket);
        return new Response(request.method === 'HEAD' ? null : JSON.stringify(cli), {
          headers: { ...noCache, 'Content-Type': 'application/json; charset=utf-8' },
        });
      }
      if (pathname.startsWith('/downloads/') && pathname !== latest) {
        return await archive(request, bucket, pathname.slice('/downloads/'.length));
      }
      if (![latest, feed, metadata].includes(pathname)) return fail(404);
      const current = await bucket.get(stableKey);
      if (!current || current.size > 131072) return fail(503, { 'Retry-After': '60' });
      const { appcast, ...details } = validateRelease(await current.json());
      const url = site + '/downloads/' + details.file;
      if (pathname === latest) {
        return new Response(null, { status: 302, headers: { ...noCache, Location: url } });
      }
      // Preserve Sparkle's signed XML byte for byte. Do not parse and serialize it.
      const body = pathname === feed ? appcast : JSON.stringify({ ...details, url });
      const type = pathname === feed ? 'application/rss+xml' : 'application/json';
      return new Response(request.method === 'HEAD' ? null : body, {
        headers: { ...noCache, 'Content-Type': type + '; charset=utf-8' },
      });
    } catch {
      return fail(503, { 'Retry-After': '60' });
    }
  },
};
